import crypto from 'node:crypto';

function base64url(input) {
  return Buffer.from(input).toString('base64url');
}

function parseJwt(token) {
  const parts = String(token).split('.');
  if (parts.length !== 3) throw new Error('Invalid token');
  return {
    header: JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')),
    payload: JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')),
    signature: parts[2],
    signingInput: `${parts[0]}.${parts[1]}`
  };
}

export function verifyJwt(token, secret) {
  const parsed = parseJwt(token);
  if (parsed.header.alg !== 'HS256') throw new Error('Unsupported token algorithm');
  const expected = crypto.createHmac('sha256', secret).update(parsed.signingInput).digest('base64url');
  const a = Buffer.from(expected);
  const b = Buffer.from(parsed.signature);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('Invalid token');
  if (parsed.payload.exp && Date.now() >= parsed.payload.exp * 1000) throw new Error('Token expired');
  return parsed.payload;
}

export function signJwt(payload, secret) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const encodedHeader = base64url(JSON.stringify(header));
  const encodedPayload = base64url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto.createHmac('sha256', secret).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}
