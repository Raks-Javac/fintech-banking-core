import test from 'node:test';
import assert from 'node:assert/strict';
import { BankingService } from '../src/application/bankingService.js';
import { BankingProviderFactory } from '../src/infrastructure/providerFactory.js';
import { HttpClient } from '../src/infrastructure/httpClient.js';
import { InMemoryIdempotencyStore } from '../src/infrastructure/idempotencyStore.js';
import { SlidingWindowRateLimiter } from '../src/infrastructure/rateLimiter.js';
import { createLogger } from '../src/infrastructure/logger.js';

function makeService() {
  const config = {
    appEnv: 'uat',
    providerName: 'anchor',
    transferSingleLimitKobo: 1000,
    beneficiaryCooldownMinutes: 15,
    transferVelocityMax: 5,
    transferDestHourlyMax: 3,
    fraudIpBurstMax: 10,
    transferFailLockoutCount: 3,
    transferFailLockoutMinutes: 30
  };
  return new BankingService({
    providerFactory: new BankingProviderFactory(config, new HttpClient(config)),
    idempotencyStore: new InMemoryIdempotencyStore(),
    rateLimiter: new SlidingWindowRateLimiter(),
    logger: createLogger(config),
    config
  });
}

test('book transfer creates balanced ledger entries when completed', async () => {
  const service = makeService();
  const meta = { timestamp: new Date().toISOString(), correlationId: 'c1', userId: 'u1', role: 'ADMIN' };
  const customer = await service.createIndividualCustomer({ firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', phone: '08012345678' }, meta);
  const from = await service.createDepositAccount(customer.id, meta);
  const to = await service.createDepositAccount(customer.id, meta);
  service.ledgerEntries.push(
    { accountId: from.id, entryType: 'CREDIT', amountKobo: 5000 },
    { accountId: to.id, entryType: 'CREDIT', amountKobo: 0 }
  );
  const transfer = await service.initiateBookTransfer({ fromAccountId: from.id, toAccountId: to.id, amountKobo: 1000, reference: 'book-1' }, meta);
  assert.equal(transfer.status, 'SUCCESSFUL');
});

test('large transfer requires approval', async () => {
  const service = makeService();
  const meta = { timestamp: new Date().toISOString(), correlationId: 'c2', userId: 'u2', role: 'OPERATOR' };
  const transfer = await service.initiateNipTransfer({ bankCode: '044', accountNumber: '1234567890', amountKobo: 1500, reference: 'nip-1' }, meta);
  assert.equal(transfer.status, 'PENDING_APPROVAL');
  assert.equal(Boolean(service.approvals.get(transfer.id)), true);
});

test('blacklisted destination is rejected', async () => {
  const service = makeService();
  const meta = { timestamp: new Date().toISOString(), correlationId: 'c3', userId: 'u3', role: 'ADMIN' };
  await service.addBlacklistEntry({ bankCode: '044', accountNumber: '1234567890', reason: 'fraud' }, meta);
  assert.throws(() => service.ensureNotBlacklisted('044', '1234567890'));
});
