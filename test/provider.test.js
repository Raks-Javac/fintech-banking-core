import test from 'node:test';
import assert from 'node:assert/strict';
import { BankingProviderFactory } from '../src/infrastructure/providerFactory.js';
import { HttpClient } from '../src/infrastructure/httpClient.js';

test('provider factory falls back to anchor for unsupported capability', () => {
  const factory = new BankingProviderFactory({}, new HttpClient({}));
  const provider = factory.resolveForCapability('mock', 'webhooks');
  assert.equal(provider.name, 'anchor');
});
