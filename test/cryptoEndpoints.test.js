import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createServer } from '../src/api/server.js';

function makeConfig() {
  return {
    appEnv: 'uat',
    jwtSecret: 'local-test-jwt-secret',
    payloadEncryptionSecret: 'local-test-payload-secret',
    anchorAllowedIps: ['127.0.0.1'],
    anchorWebhookSecret: 'local-test-webhook-secret',
    transferSingleLimitKobo: 1000,
    beneficiaryCooldownMinutes: 15,
    transferVelocityMax: 5,
    transferDestHourlyMax: 3,
    fraudIpBurstMax: 10,
    fraudAmountAnomalyMultiplier: 10,
    transferFailLockoutCount: 3,
    transferFailLockoutMinutes: 30
  };
}

function makeServer() {
  const config = makeConfig();
  const logger = { info() {}, warn() {}, error() {} };
  const service = {};
  const idempotencyStore = {
    async get() {
      return null;
    },
    async set() {}
  };
  const rateLimiter = {
    async check({ limit, windowMs }) {
      return {
        allowed: true,
        limit,
        remaining: Math.max(limit - 1, 0),
        reset: Date.now() + windowMs
      };
    }
  };
  return createServer({ config, logger, service, idempotencyStore, rateLimiter });
}

function makeRequest(path, body) {
  const request = Readable.from([Buffer.from(JSON.stringify(body), 'utf8')]);
  request.method = 'POST';
  request.url = path;
  request.headers = {
    host: 'localhost',
    'content-type': 'application/json'
  };
  request.socket = { remoteAddress: '127.0.0.1' };
  return request;
}

function makeResponse() {
  const state = {
    statusCode: 0,
    headers: {},
    body: ''
  };
  return {
    state,
    setHeader(name, value) {
      state.headers[String(name).toLowerCase()] = String(value);
    },
    writeHead(statusCode, headers = {}) {
      state.statusCode = statusCode;
      for (const [key, value] of Object.entries(headers)) {
        state.headers[String(key).toLowerCase()] = String(value);
      }
    },
    end(chunk = '') {
      state.body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    }
  };
}

test('uat crypto endpoints encrypt and decrypt payloads', async (t) => {
  const server = makeServer();
  const payload = { customerId: 'cus_123', amountKobo: 50000, reference: 'crypto-demo-1' };

  const encryptReq = makeRequest('/crypto/encrypt', payload);
  const encryptRes = makeResponse();
  await server.listeners('request')[0](encryptReq, encryptRes);
  const encrypted = JSON.parse(encryptRes.state.body);
  assert.equal(encryptRes.state.statusCode, 200);
  assert.equal(typeof encrypted.data, 'string');

  const decryptReq = makeRequest('/crypto/decrypt', encrypted);
  const decryptRes = makeResponse();
  await server.listeners('request')[0](decryptReq, decryptRes);
  const decrypted = JSON.parse(decryptRes.state.body);
  assert.equal(decryptRes.state.statusCode, 200);
  assert.equal(decrypted.status, true);
  assert.deepEqual(decrypted.data, payload);
});
