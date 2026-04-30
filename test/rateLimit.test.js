import assert from 'node:assert/strict';
import test from 'node:test';
import { SlidingWindowRateLimiter } from '../src/infrastructure/rateLimiter.js';

test('sliding window rate limiter blocks after limit', async () => {
  const limiter = new SlidingWindowRateLimiter();
  const first = await limiter.check({ key: 'u1', route: 'POST /transfers/nip', limit: 2, windowMs: 1000 });
  const second = await limiter.check({ key: 'u1', route: 'POST /transfers/nip', limit: 2, windowMs: 1000 });
  const third = await limiter.check({ key: 'u1', route: 'POST /transfers/nip', limit: 2, windowMs: 1000 });
  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(third.allowed, false);
});
