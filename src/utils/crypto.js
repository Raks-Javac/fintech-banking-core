import crypto from 'node:crypto';

export function uuidv4() {
  return crypto.randomUUID();
}

export function hmacSha1Base64(secret, body) {
  return crypto.createHmac('sha1', secret).update(body).digest('base64');
}

export function timingSafeEqualBase64(a, b) {
  const aBuf = Buffer.from(String(a), 'utf8');
  const bBuf = Buffer.from(String(b), 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function hashResponse(value) {
  return crypto.createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
}

export function generateReference(prefix) {
  return lower(prefix) + '-' + crypto.randomUUID().toLowerCase();
}

function lower(prefix) {
  return String(prefix ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '');
}
