import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config/env.js';

test('loadConfig fails when required env vars are missing', () => {
  const old = { ...process.env };
  process.env.APP_ENV = 'uat';
  process.env.ANCHOR_ALLOWED_IPS = '127.0.0.1';
  assert.throws(() => loadConfig(), /Missing required environment variable/);
  process.env = old;
});
