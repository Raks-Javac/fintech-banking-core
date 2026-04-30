import test from 'node:test';
import assert from 'node:assert/strict';
import { hmacSha1Base64 } from '../src/utils/crypto.js';
import { verifyWebhookSignature } from '../src/api/middleware.js';

test('webhook signature verification accepts valid signature', () => {
  const body = '{"eventId":"evt_1"}';
  const secret = 'secret';
  const signature = hmacSha1Base64(secret, body);
  assert.equal(verifyWebhookSignature(body, secret, signature), true);
});

test('webhook signature verification rejects tampered body', () => {
  const secret = 'secret';
  const signature = hmacSha1Base64(secret, '{"eventId":"evt_1"}');
  assert.equal(verifyWebhookSignature('{"eventId":"evt_2"}', secret, signature), false);
});
