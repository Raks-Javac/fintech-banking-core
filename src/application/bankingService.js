import crypto from 'node:crypto';
import { Money, AccountNumber, Reference } from '../domain/valueObjects.js';
import { lowerAlnumHyphen, maskAccountNumber, sanitizeString } from '../utils/normalize.js';
import { uuidv4, generateReference } from '../utils/crypto.js';
import { createCustomerKycService } from './services/customerKycService.js';
import { createTransferService } from './services/transferService.js';
import { createBillService } from './services/billService.js';
import { createBlacklistService } from './services/blacklistService.js';
import { createWebhookService } from './services/webhookService.js';

const STATUSES = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  SUCCESSFUL: 'SUCCESSFUL',
  FAILED: 'FAILED',
  REVERSED: 'REVERSED',
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  PENDING_CLEARANCE: 'PENDING_CLEARANCE'
};

export class BankingService {
  constructor({ providerFactory, idempotencyStore, rateLimiter, logger, config }) {
    this.providerFactory = providerFactory;
    this.idempotencyStore = idempotencyStore;
    this.rateLimiter = rateLimiter;
    this.logger = logger;
    this.config = config;

    this.customers = new Map();
    this.accounts = new Map();
    this.counterparties = new Map();
    this.transfers = new Map();
    this.billPayments = new Map();
    this.webhookEvents = new Map();
    this.webhookLocks = new Map();
    this.ledgerEntries = [];
    this.blacklist = new Map();
    this.approvals = new Map();
    this.fraudFlags = [];
    this.auditLogs = [];
    this.billers = [
      { id: 'biller_electricity', name: 'Electricity' },
      { id: 'biller_tv', name: 'TV Subscription' },
      { id: 'biller_water', name: 'Water' }
    ];
    this.productsByBiller = new Map([
      ['biller_electricity', [{ id: 'prepaid', name: 'Prepaid' }, { id: 'postpaid', name: 'Postpaid' }]],
      ['biller_tv', [{ id: 'dstv', name: 'DStv' }, { id: 'gotv', name: 'GOtv' }]],
      ['biller_water', [{ id: 'monthly', name: 'Monthly' }]]
    ]);
    this.banks = [
      { code: '044', name: 'Access Bank' },
      { code: '011', name: 'First Bank' },
      { code: '058', name: 'GTBank' }
    ];
    this.failedAttempts = new Map();
    this.rateState = new Map();

    Object.assign(
      this,
      createCustomerKycService(this),
      createTransferService(this),
      createBillService(this),
      createBlacklistService(this),
      createWebhookService(this)
    );
  }

  async createIndividualCustomer(dto, meta) {
    return this.createCustomer('individual', dto, meta);
  }

  async createBusinessCustomer(dto, meta) {
    return this.createCustomer('business', dto, meta);
  }

  async createCustomer(kind, dto, meta) {
    this.assertNoUnknownFields(dto, kind === 'individual'
      ? ['firstName', 'lastName', 'email', 'phone', 'dateOfBirth']
      : ['businessName', 'rcNumber', 'email', 'phone', 'contactName']);
    const id = `cus_${uuidv4()}`;
    const customer = {
      id,
      kind,
      status: 'PENDING',
      ...this.cleanObject(dto),
      createdAt: meta.timestamp,
      updatedAt: meta.timestamp,
      version: 1,
      correlationId: meta.correlationId
    };
    this.customers.set(id, customer);
    this.audit('customer_created', { resourceType: 'customer', resourceId: id, afterState: customer, meta });
    return this.publicCustomer(customer);
  }

  async verifyIndividualCustomer(customerId, kycData, meta) {
    const customer = this.mustGetCustomer(customerId);
    this.assertNoUnknownFields(kycData, ['bvn', 'nin', 'dateOfBirth', 'documentNumber']);
    const status = 'VERIFIED';
    const next = { ...customer, kycStatus: status, updatedAt: meta.timestamp, version: customer.version + 1 };
    this.customers.set(customerId, next);
    this.audit('kyc_submitted', { resourceType: 'customer', resourceId: customerId, beforeState: customer, afterState: next, meta });
    return { customerId, kycStatus: status };
  }

  async getCustomer(customerId) {
    const customer = this.customers.get(customerId);
    return customer ? this.publicCustomer(customer) : null;
  }

  async getKycStatus(customerId) {
    const customer = this.mustGetCustomer(customerId);
    return { customerId, kycStatus: customer.kycStatus ?? 'PENDING' };
  }

  async createDepositAccount(customerId, meta) {
    const customer = this.mustGetCustomer(customerId);
    const id = `acc_${uuidv4()}`;
    const accountNumber = this.generateAccountNumber(id);
    const account = {
      id,
      customerId: customer.id,
      accountNumberEncrypted: this.encryptAccountNumber(accountNumber),
      accountNumberMasked: maskAccountNumber(accountNumber),
      accountNumberLast4: accountNumber.slice(-4),
      status: 'OPEN',
      balanceKobo: 0,
      currency: 'NGN',
      createdAt: meta.timestamp,
      updatedAt: meta.timestamp,
      version: 1,
      correlationId: meta.correlationId
    };
    this.accounts.set(id, account);
    this.audit('account_opened', { resourceType: 'account', resourceId: id, afterState: account, meta });
    return this.publicAccount(account);
  }

  async getAccount(accountId) {
    const account = this.accounts.get(accountId);
    return account ? this.publicAccount(account) : null;
  }

  async getAccountBalance(accountId) {
    this.mustGetAccount(accountId);
    const credits = this.ledgerEntries
      .filter((entry) => entry.accountId === accountId && entry.entryType === 'CREDIT')
      .reduce((sum, entry) => sum + entry.amountKobo, 0);
    const debits = this.ledgerEntries
      .filter((entry) => entry.accountId === accountId && entry.entryType === 'DEBIT')
      .reduce((sum, entry) => sum + entry.amountKobo, 0);
    return { amountKobo: credits - debits, currency: 'NGN' };
  }

  async listBanks() {
    return { banks: this.banks };
  }

  async verifyAccount(bankCode, accountNumber) {
    if (!/^\d{3}$/.test(String(bankCode))) throw new Error('Bank code must be exactly 3 digits');
    const normalized = new AccountNumber(accountNumber).value;
    return {
      bankCode,
      accountNumber: maskAccountNumber(normalized),
      verified: true
    };
  }

  async createCounterparty(dto, meta) {
    this.assertNoUnknownFields(dto, ['bankCode', 'accountNumber', 'name']);
    this.ensureNotBlacklisted(dto.bankCode, dto.accountNumber);
    const id = `cp_${uuidv4()}`;
    const accountNumber = new AccountNumber(dto.accountNumber).value;
    const counterparty = {
      id,
      bankCode: String(dto.bankCode),
      accountNumberEncrypted: this.encryptAccountNumber(accountNumber),
      accountNumberMasked: maskAccountNumber(accountNumber),
      name: sanitizeString(dto.name),
      firstSeenAt: meta.timestamp,
      createdAt: meta.timestamp,
      updatedAt: meta.timestamp,
      version: 1,
      correlationId: meta.correlationId
    };
    this.counterparties.set(id, counterparty);
    this.audit('counterparty_created', { resourceType: 'counterparty', resourceId: id, afterState: counterparty, meta });
    return this.publicCounterparty(counterparty);
  }

  async listBillers() {
    return { billers: this.billers };
  }

  async listProducts(billerId) {
    return { products: this.productsByBiller.get(billerId) ?? [] };
  }

  async initiateNipTransfer(dto, meta) {
    return this.initiateTransfer('NIP', dto, meta);
  }

  async initiateBookTransfer(dto, meta) {
    return this.initiateTransfer('BOOK', dto, meta);
  }

  async initiateBulkTransfer(dto, meta) {
    this.assertNoUnknownFields(dto, ['items']);
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new Error('Bulk transfer requires items');
    }
    const transfer = this.createTransferRecord('BULK', {
      amountKobo: dto.items.reduce((sum, item) => sum + this.normalizeAmount(item.amountKobo), 0),
      currency: 'NGN',
      reference: dto.reference,
      status: STATUSES.PROCESSING,
      meta
    });
    transfer.items = [];
    for (const item of dto.items.slice(0, 5)) {
      const sub = await this.initiateTransfer('NIP', item, meta);
      transfer.items.push(sub);
    }
    return { ...this.publicTransfer(transfer), items: transfer.items };
  }

  async initiateTransfer(type, dto, meta) {
    const allowedFields = type === 'BOOK'
      ? ['fromAccountId', 'toAccountId', 'amountKobo', 'reference', 'description']
      : ['bankCode', 'accountNumber', 'counterpartyId', 'amountKobo', 'reference', 'description'];
    this.assertNoUnknownFields(dto, allowedFields);

    const amount = this.normalizeAmount(dto.amountKobo);
    if (amount > this.config.transferSingleLimitKobo) {
      const transfer = this.createTransferRecord(type, { ...dto, amountKobo: amount, meta, status: STATUSES.PENDING_APPROVAL });
      this.createApprovalRequest(transfer.id, meta);
      this.raiseFraudFlag('maker_checker_required', transfer, meta);
      return this.publicTransfer(transfer);
    }

    this.checkFraudVelocity(meta, dto);
    this.checkFailLockout(meta);

    const reference = this.normalizeReference(dto.reference ?? generateReference(type.toLowerCase()));
    if (this.transfersHasReference(reference)) {
      throw new Error('Duplicate reference');
    }

    if (type === 'NIP') {
      this.ensureNotBlacklisted(dto.bankCode, dto.accountNumber);
    }

    const counterparty = dto.counterpartyId ? this.counterparties.get(dto.counterpartyId) : null;

    const transfer = this.createTransferRecord(type, {
      ...dto,
      amountKobo: amount,
      reference,
      status: counterparty && this.isNewCounterparty(counterparty)
        ? STATUSES.PENDING_CLEARANCE
        : STATUSES.PROCESSING,
      meta
    });

    this.audit('transfer_initiated', {
      resourceType: 'transfer',
      resourceId: transfer.id,
      afterState: transfer,
      ruleTriggered: transfer.requiresReview ? 'amount_anomaly' : null,
      meta
    });

    if (transfer.status === STATUSES.PROCESSING && type === 'BOOK') {
      await this.completeBookTransfer(transfer, meta);
    }

    return this.publicTransfer(transfer);
  }

  async verifyTransfer(transferId) {
    const transfer = this.mustGetTransfer(transferId);
    return { transferId, status: transfer.status, requiresReview: Boolean(transfer.requiresReview) };
  }

  async getTransferStatus(transferId) {
    const transfer = this.transfers.get(transferId);
    return transfer ? this.publicTransfer(transfer) : null;
  }

  async initiateBillPayment(dto, meta) {
    this.assertNoUnknownFields(dto, ['billerId', 'productId', 'customerId', 'amountKobo', 'reference']);
    const amount = this.normalizeAmount(dto.amountKobo);
    const id = `bill_${uuidv4()}`;
    const payment = {
      id,
      billerId: dto.billerId,
      productId: dto.productId,
      customerId: dto.customerId,
      amountKobo: amount,
      currency: 'NGN',
      reference: this.normalizeReference(dto.reference ?? generateReference('bill')),
      status: STATUSES.PROCESSING,
      createdAt: meta.timestamp,
      updatedAt: meta.timestamp,
      version: 1,
      correlationId: meta.correlationId
    };
    this.billPayments.set(id, payment);
    this.audit('bill_payment_initiated', { resourceType: 'bill_payment', resourceId: id, afterState: payment, meta });
    return payment;
  }

  async handleWebhookEvent(event, meta) {
    const eventId = String(event.eventId ?? '');
    if (!eventId) throw new Error('Missing eventId');
    if (this.webhookEvents.has(eventId)) return { ignored: true };
    if (this.webhookLocks.has(eventId)) return { ignored: true };
    this.webhookLocks.set(eventId, true);
    this.webhookEvents.set(eventId, { ...event, receivedAt: meta.timestamp, correlationId: meta.correlationId });
    try {
      switch (event.type) {
        case 'customer.created':
          return this.applyCustomerWebhook(event, meta);
        case 'account.opened':
          return this.applyAccountWebhook(event, meta);
        case 'transfer.successful':
          return this.applyTransferSuccessfulWebhook(event, meta);
        case 'transfer.failed':
          return this.applyTransferFailedWebhook(event, meta);
        case 'transfer.reversed':
          return this.applyTransferReversedWebhook(event, meta);
        case 'payment.successful':
          return this.applyBillPaymentWebhook(event, meta, STATUSES.SUCCESSFUL);
        case 'payment.failed':
          return this.applyBillPaymentWebhook(event, meta, STATUSES.FAILED);
        default:
          return { ignored: true };
      }
    } finally {
      this.webhookLocks.delete(eventId);
    }
  }

  async addBlacklistEntry(dto, meta) {
    this.assertNoUnknownFields(dto, ['bankCode', 'accountNumber', 'reason']);
    const id = `blk_${uuidv4()}`;
    const entry = {
      id,
      bankCode: String(dto.bankCode),
      accountNumberEncrypted: this.encryptAccountNumber(new AccountNumber(dto.accountNumber).value),
      reason: sanitizeString(dto.reason),
      addedAt: meta.timestamp,
      addedBy: meta.userId ?? null,
      isActive: true
    };
    this.blacklist.set(id, entry);
    this.audit('blacklist_entry_added', { resourceType: 'blacklist', resourceId: id, afterState: entry, meta });
    return entry;
  }

  async listFraudFlags() {
    return { fraudFlags: [...this.fraudFlags] };
  }

  async approveTransfer(transferId, notes, meta) {
    const transfer = this.mustGetTransfer(transferId);
    const approval = this.mustGetApprovalRequest(transferId);
    if (approval.initiatedBy === meta.userId) throw new Error('Initiator cannot approve own transfer');
    approval.status = 'Approved';
    approval.reviewedBy = meta.userId;
    approval.reviewedAt = meta.timestamp;
    approval.notes = sanitizeString(notes ?? '');
    transfer.status = STATUSES.PROCESSING;
    transfer.updatedAt = meta.timestamp;
    this.audit('transfer_approved', { resourceType: 'transfer', resourceId: transferId, afterState: transfer, meta });
    return transfer;
  }

  async rejectTransfer(transferId, notes, meta) {
    const transfer = this.mustGetTransfer(transferId);
    const approval = this.mustGetApprovalRequest(transferId);
    approval.status = 'Rejected';
    approval.reviewedBy = meta.userId;
    approval.reviewedAt = meta.timestamp;
    approval.notes = sanitizeString(notes ?? '');
    transfer.status = STATUSES.FAILED;
    transfer.updatedAt = meta.timestamp;
    this.audit('transfer_rejected', { resourceType: 'transfer', resourceId: transferId, afterState: transfer, meta });
    return transfer;
  }

  async createCustomerSessionToken() {
    return { token: uuidv4() };
  }

  audit(action, { resourceType, resourceId, beforeState = null, afterState = null, meta, ruleTriggered = null }) {
    const record = {
      id: `aud_${uuidv4()}`,
      actorId: meta?.userId ?? 'system',
      actorRole: meta?.role ?? 'SYSTEM',
      resourceType,
      resourceId,
      action,
      beforeState,
      afterState,
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
      correlationId: meta?.correlationId ?? null,
      timestamp: meta?.timestamp ?? new Date().toISOString(),
      ruleTriggered
    };
    this.auditLogs.push(record);
    return record;
  }

  createTransferRecord(type, input) {
    const id = `trf_${uuidv4()}`;
    const amountKobo = this.normalizeAmount(input.amountKobo);
    const transfer = {
      id,
      type,
      fromAccountId: input.fromAccountId ?? null,
      toAccountId: input.toAccountId ?? null,
      bankCode: input.bankCode ?? null,
      accountNumber: input.accountNumber ? maskAccountNumber(new AccountNumber(input.accountNumber).value) : null,
      counterpartyId: input.counterpartyId ?? null,
      amountKobo,
      currency: 'NGN',
      reference: this.normalizeReference(input.reference ?? generateReference(type.toLowerCase())),
      description: sanitizeString(input.description ?? ''),
      status: input.status ?? STATUSES.PROCESSING,
      requiresReview: Boolean(input.requiresReview),
      createdAt: input.meta.timestamp,
      updatedAt: input.meta.timestamp,
      version: 1,
      correlationId: input.meta.correlationId,
      createdBy: input.meta.userId ?? null
    };
    this.transfers.set(id, transfer);
    if (amountKobo > this.config.transferSingleLimitKobo) {
      transfer.requiresReview = true;
    }
    return transfer;
  }

  async completeBookTransfer(transfer, meta) {
    const fromAccount = this.mustGetAccount(transfer.fromAccountId);
    const toAccount = this.mustGetAccount(transfer.toAccountId);
    this.ensureSufficientFunds(fromAccount.id, transfer.amountKobo);
    this.appendLedgerPair({
      transferId: transfer.id,
      debitAccountId: fromAccount.id,
      creditAccountId: toAccount.id,
      amountKobo: transfer.amountKobo,
      reference: transfer.reference,
      description: transfer.description,
      correlationId: meta.correlationId
    });
    transfer.status = STATUSES.SUCCESSFUL;
    transfer.updatedAt = meta.timestamp;
    this.audit('ledger_entry_created', { resourceType: 'transfer', resourceId: transfer.id, afterState: transfer, meta });
    return transfer;
  }

  appendLedgerPair({ transferId, debitAccountId, creditAccountId, amountKobo, reference, description, correlationId }) {
    const timestamp = new Date().toISOString();
    const debit = this.createLedgerEntry({ accountId: debitAccountId, transferId, entryType: 'DEBIT', amountKobo, reference, description, correlationId, timestamp });
    const credit = this.createLedgerEntry({ accountId: creditAccountId, transferId, entryType: 'CREDIT', amountKobo, reference, description, correlationId, timestamp });
    this.ledgerEntries.push(debit, credit);
    return [debit, credit];
  }

  createLedgerEntry({ accountId, transferId, entryType, amountKobo, reference, description, correlationId, timestamp }) {
    return {
      id: `led_${uuidv4()}`,
      accountId,
      transferId,
      entryType,
      amountKobo,
      currency: 'NGN',
      reference,
      description,
      createdAt: timestamp,
      correlationId
    };
  }

  createApprovalRequest(transferId, meta) {
    const record = {
      id: `apr_${uuidv4()}`,
      transferId,
      initiatedBy: meta.userId ?? null,
      reviewedBy: null,
      status: 'Pending Approval',
      initiatedAt: meta.timestamp,
      reviewedAt: null,
      notes: null,
      correlationId: meta.correlationId
    };
    this.approvals.set(transferId, record);
    this.audit('approval_requested', { resourceType: 'transfer', resourceId: transferId, afterState: record, meta });
    return record;
  }

  mustGetApprovalRequest(transferId) {
    const approval = this.approvals.get(transferId);
    if (!approval) throw new Error('Approval request not found');
    return approval;
  }

  mustGetCustomer(customerId) {
    const customer = this.customers.get(customerId);
    if (!customer) throw new Error('Customer not found');
    return customer;
  }

  mustGetAccount(accountId) {
    const account = this.accounts.get(accountId);
    if (!account) throw new Error('Account not found');
    return account;
  }

  mustGetTransfer(transferId) {
    const transfer = this.transfers.get(transferId);
    if (!transfer) throw new Error('Transfer not found');
    return transfer;
  }

  ensureSufficientFunds(accountId, amountKobo) {
    const balance = this.ledgerEntries
      .filter((entry) => entry.accountId === accountId)
      .reduce((sum, entry) => sum + (entry.entryType === 'CREDIT' ? entry.amountKobo : -entry.amountKobo), 0);
    if (balance < amountKobo) {
      throw new Error('Insufficient funds');
    }
  }

  publicCustomer(customer) {
    return {
      id: customer.id,
      kind: customer.kind,
      status: customer.status,
      firstName: customer.firstName,
      lastName: customer.lastName,
      businessName: customer.businessName,
      email: customer.email,
      phone: customer.phone ? `****${String(customer.phone).slice(-4)}` : undefined,
      createdAt: customer.createdAt,
      updatedAt: customer.updatedAt,
      version: customer.version
    };
  }

  publicAccount(account) {
    return {
      id: account.id,
      customerId: account.customerId,
      status: account.status,
      accountNumberMasked: account.accountNumberMasked,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
      version: account.version
    };
  }

  publicCounterparty(counterparty) {
    return {
      id: counterparty.id,
      bankCode: counterparty.bankCode,
      accountNumberMasked: counterparty.accountNumberMasked,
      name: counterparty.name,
      firstSeenAt: counterparty.firstSeenAt
    };
  }

  publicTransfer(transfer) {
    return {
      id: transfer.id,
      type: transfer.type,
      amountKobo: transfer.amountKobo,
      currency: transfer.currency,
      reference: transfer.reference,
      description: transfer.description,
      status: transfer.status,
      requiresReview: transfer.requiresReview,
      createdAt: transfer.createdAt,
      updatedAt: transfer.updatedAt,
      version: transfer.version
    };
  }

  normalizeAmount(value) {
    const amount = Number(value);
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new Error('Amount must be a positive integer in kobo');
    }
    return new Money(amount, 'NGN').amountKobo;
  }

  normalizeReference(value) {
    return new Reference(value).value;
  }

  cleanObject(dto) {
    const out = {};
    for (const [key, value] of Object.entries(dto ?? {})) {
      out[key] = typeof value === 'string' ? sanitizeString(value) : value;
    }
    return out;
  }

  assertNoUnknownFields(dto, allowed) {
    const keys = Object.keys(dto ?? {});
    const unknown = keys.filter((key) => !allowed.includes(key));
    if (unknown.length > 0) throw new Error(`Unexpected field(s): ${unknown.join(', ')}`);
  }

  encryptAccountNumber(accountNumber) {
    const hash = crypto.createHash('sha256').update(String(accountNumber)).digest('hex');
    return `enc:${hash}`;
  }

  generateAccountNumber(seed) {
    const digits = crypto.createHash('sha256').update(seed).digest('hex').replace(/\D/g, '');
    return String(parseInt(digits.slice(0, 10).padEnd(10, '0'), 10)).padStart(10, '0').slice(0, 10);
  }

  ensureNotBlacklisted(bankCode, accountNumber) {
    const normalized = new AccountNumber(accountNumber).value;
    for (const entry of this.blacklist.values()) {
      if (!entry.isActive) continue;
      if (entry.bankCode === String(bankCode) && entry.accountNumberEncrypted === this.encryptAccountNumber(normalized)) {
        throw new Error('Transfer cannot be processed');
      }
    }
  }

  isNewCounterparty(counterparty) {
    const createdAt = new Date(counterparty.firstSeenAt).getTime();
    return (Date.now() - createdAt) / 60000 < this.config.beneficiaryCooldownMinutes;
  }

  checkFraudVelocity(meta, dto) {
    const userKey = `user:${meta.userId ?? 'anonymous'}`;
    const ipKey = `ip:${meta.ipAddress ?? 'unknown'}`;
    const destKey = `dest:${String(dto.accountNumber ?? dto.toAccountId ?? '')}`;

    const userCount = this.bumpWindow(this.rateState, userKey, 10 * 60 * 1000);
    const ipCount = this.bumpWindow(this.rateState, ipKey, 5 * 60 * 1000);
    const destCount = this.bumpWindow(this.rateState, destKey, 60 * 60 * 1000);

    if (userCount > this.config.transferVelocityMax) throw new Error('Transfer velocity limit exceeded');
    if (ipCount > this.config.fraudIpBurstMax) throw new Error('Transfer initiation temporarily blocked');
    if (destCount > this.config.transferDestHourlyMax) throw new Error('Destination velocity limit exceeded');
  }

  bumpWindow(store, key, windowMs) {
    const now = Date.now();
    const arr = store.get(key) ?? [];
    const recent = arr.filter((ts) => ts > now - windowMs);
    recent.push(now);
    store.set(key, recent);
    return recent.length;
  }

  checkFailLockout(meta) {
    const key = `fail:${meta.userId ?? 'anonymous'}`;
    const record = this.failedAttempts.get(key);
    if (!record) return;
    if (record.lockedUntil && record.lockedUntil > Date.now()) {
      throw new Error('Transfer temporarily restricted');
    }
  }

  recordTransferFailure(meta) {
    const key = `fail:${meta.userId ?? 'anonymous'}`;
    const entry = this.failedAttempts.get(key) ?? { failures: [] };
    entry.failures = entry.failures.filter((ts) => ts > Date.now() - 15 * 60 * 1000);
    entry.failures.push(Date.now());
    if (entry.failures.length >= this.config.transferFailLockoutCount) {
      entry.lockedUntil = Date.now() + this.config.transferFailLockoutMinutes * 60 * 1000;
    }
    this.failedAttempts.set(key, entry);
  }

  raiseFraudFlag(rule, transfer, meta) {
    const flag = {
      id: `fraud_${uuidv4()}`,
      transferId: transfer.id,
      ruleTriggered: rule,
      createdAt: meta.timestamp,
      correlationId: meta.correlationId,
      status: 'OPEN'
    };
    this.fraudFlags.push(flag);
    this.audit('fraud_flag_raised', { resourceType: 'transfer', resourceId: transfer.id, afterState: flag, meta, ruleTriggered: rule });
    return flag;
  }

  transfersHasReference(reference) {
    for (const transfer of this.transfers.values()) {
      if (transfer.reference === reference) return true;
    }
    return false;
  }

  applyCustomerWebhook(event, meta) {
    const customer = this.customers.get(event.customerId);
    if (!customer) return { ignored: true };
    const next = { ...customer, status: event.status ?? 'ACTIVE', updatedAt: meta.timestamp, version: customer.version + 1 };
    this.customers.set(customer.id, next);
    return { updated: true };
  }

  applyAccountWebhook(event, meta) {
    const account = this.accounts.get(event.accountId);
    if (!account) return { ignored: true };
    const next = { ...account, status: event.status ?? 'OPEN', updatedAt: meta.timestamp, version: account.version + 1 };
    this.accounts.set(account.id, next);
    return { updated: true };
  }

  applyTransferSuccessfulWebhook(event, meta) {
    const transfer = this.mustGetTransfer(event.transferId);
    const next = { ...transfer, status: STATUSES.SUCCESSFUL, updatedAt: meta.timestamp, version: transfer.version + 1 };
    this.transfers.set(transfer.id, next);
    if (next.type === 'BOOK') {
      this.completeBookTransfer(next, meta);
    } else {
      const debitAccountId = next.fromAccountId ?? next.accountId ?? null;
      const creditAccountId = next.toAccountId ?? next.destinationAccountId ?? null;
      if (debitAccountId && creditAccountId) {
        this.appendLedgerPair({
          transferId: next.id,
          debitAccountId,
          creditAccountId,
          amountKobo: next.amountKobo,
          reference: next.reference,
          description: next.description,
          correlationId: meta.correlationId
        });
      }
    }
    return { updated: true };
  }

  applyTransferFailedWebhook(event, meta) {
    const transfer = this.mustGetTransfer(event.transferId);
    const next = { ...transfer, status: STATUSES.FAILED, updatedAt: meta.timestamp, version: transfer.version + 1 };
    this.transfers.set(transfer.id, next);
    this.recordTransferFailure({ userId: transfer.createdBy });
    return { updated: true };
  }

  applyTransferReversedWebhook(event, meta) {
    const transfer = this.mustGetTransfer(event.transferId);
    const next = { ...transfer, status: STATUSES.REVERSED, updatedAt: meta.timestamp, version: transfer.version + 1 };
    this.transfers.set(transfer.id, next);
    return { updated: true };
  }

  applyBillPaymentWebhook(event, meta, status) {
    const payment = this.billPayments.get(event.paymentId);
    if (!payment) return { ignored: true };
    const next = { ...payment, status, updatedAt: meta.timestamp, version: payment.version + 1 };
    this.billPayments.set(payment.id, next);
    return { updated: true };
  }
}
