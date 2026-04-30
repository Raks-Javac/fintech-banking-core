import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptJsonPayload, decryptJsonPayload } from '../src/api/middleware.js';

test('encrypted payload round-trips', () => {
  const secret = 'local-test-secret';
  const plain = { hello: 'world', amountKobo: 1000 };
  const encrypted = encryptJsonPayload(plain, secret);
  assert.equal(typeof encrypted.data, 'string');
  const decrypted = decryptJsonPayload(encrypted, secret);
  assert.deepEqual(decrypted, plain);
});
