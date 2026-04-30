import crypto from 'node:crypto';
import { failure } from './response.js';
import { uuidv4 } from '../utils/crypto.js';
import { sanitizeString } from '../utils/normalize.js';

export function createRequestContext(req, config) {
  const correlationId = req.headers['x-correlation-id'] || uuidv4();
  return {
    correlationId,
    timestamp: new Date().toISOString(),
    userId: req.user?.sub
  };
}

export function parseJsonBody(rawBody) {
  if (!rawBody) return {};
  return JSON.parse(rawBody);
}

function deriveEncryptionKey(secret) {
  return crypto.createHash('sha256').update(String(secret)).digest();
}

export function encryptJsonPayload(payload, secret) {
  const key = deriveEncryptionKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    data: Buffer.from(JSON.stringify({
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: encrypted.toString('base64')
    })).toString('base64')
  };
}

export function decryptJsonPayload(envelope, secret) {
  if (!envelope || typeof envelope !== 'object' || typeof envelope.data !== 'string') {
    throw new Error('Encrypted payload must be an object with a data field');
  }
  const key = deriveEncryptionKey(secret);
  const decoded = JSON.parse(Buffer.from(envelope.data, 'base64').toString('utf8'));
  const iv = Buffer.from(decoded.iv, 'base64');
  const tag = Buffer.from(decoded.tag, 'base64');
  const ciphertext = Buffer.from(decoded.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(plaintext);
}

export function readRawBody(req) {
  return (async () => {
    const chunks = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString('utf8');
  })();
}

export async function readApiRequestBody(req, secret, { allowPlaintext = true } = {}) {
  const rawBody = await readRawBody(req);
  if (!rawBody) return {};
  const parsed = parseJsonBody(rawBody);
  if (parsed && typeof parsed === 'object' && typeof parsed.data === 'string' && Object.keys(parsed).length === 1) {
    return decryptJsonPayload(parsed, secret);
  }
  if (allowPlaintext) return parsed;
  throw new Error('Encrypted payload required');
}

export function sanitizeBody(body) {
  if (body === null || typeof body !== 'object') return body;
  const out = Array.isArray(body) ? [] : {};
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === 'string') out[key] = sanitizeString(value);
    else if (value && typeof value === 'object') out[key] = sanitizeBody(value);
    else out[key] = value;
  }
  return out;
}

export function requireIdempotencyKey(req, res, meta, secret) {
  const key = req.headers['idempotency-key'];
  if (!key) {
    res.writeHead(400, { 'content-type': 'application/json' });
    res.end(JSON.stringify(encryptJsonPayload(JSON.parse(failure({ message: 'Missing Idempotency-Key header', meta })), secret)));
    return null;
  }
  return String(key);
}

export function verifyWebhookSignature(rawBody, secret, signature) {
  const expected = crypto.createHmac('sha1', secret).update(rawBody).digest('base64');
  const left = Buffer.from(expected);
  const right = Buffer.from(String(signature ?? ''));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}
