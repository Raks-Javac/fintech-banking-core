import test from 'node:test';
import assert from 'node:assert/strict';
import { InMemoryIdempotencyStore } from '../src/infrastructure/idempotencyStore.js';

test('idempotency store returns cached record and expires', async () => {
  const store = new InMemoryIdempotencyStore();
  await store.set('abc', 'POST:/x', { ok: true }, 10);
  const cached = await store.get('abc', 'POST:/x');
  assert.equal(cached.response.ok, true);
  await new Promise((resolve) => setTimeout(resolve, 15));
  const expired = await store.get('abc', 'POST:/x');
  assert.equal(expired, null);
});
