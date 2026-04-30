import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { signJwt } from '../src/infrastructure/jwt.js';

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const index = trimmed.indexOf('=');
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
}

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
loadDotEnv(path.join(projectRoot, '.env'));

const secret = process.env.JWT_SECRET;
if (!secret) {
  console.error('JWT_SECRET is missing. Set it in .env or the environment.');
  process.exit(1);
}

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i]?.replace(/^--/, '');
  const value = process.argv[i + 1];
  if (key) args.set(key, value);
}

const subject = args.get('sub') ?? process.env.DEV_TOKEN_SUB ?? 'dev-user-1';
const role = args.get('role') ?? process.env.DEV_TOKEN_ROLE ?? 'ADMIN';
const ttlMinutes = Number.parseInt(args.get('ttl') ?? process.env.DEV_TOKEN_TTL_MINUTES ?? '60', 10);
const token = signJwt(
  {
    sub: subject,
    role,
    exp: Math.floor(Date.now() / 1000) + (Number.isFinite(ttlMinutes) && ttlMinutes > 0 ? ttlMinutes : 60) * 60
  },
  secret
);

process.stdout.write(`${token}\n`);
