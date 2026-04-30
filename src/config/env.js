import { env } from 'node:process';

const REQUIRED = [
  'ANCHOR_BASE_URL',
  'ANCHOR_API_KEY',
  'ANCHOR_WEBHOOK_SECRET',
  'ANCHOR_ALLOWED_IPS',
  'DATABASE_ENCRYPTION_KEY_ID',
  'APP_ENV',
  'BENEFICIARY_COOLDOWN_MINUTES',
  'TRANSFER_SINGLE_LIMIT_KOBO',
  'TRANSFER_VELOCITY_MAX',
  'TRANSFER_DEST_HOURLY_MAX',
  'FRAUD_IP_BURST_MAX',
  'FRAUD_AMOUNT_ANOMALY_MULTIPLIER',
  'TRANSFER_FAIL_LOCKOUT_COUNT',
  'TRANSFER_FAIL_LOCKOUT_MINUTES',
  'JWT_SECRET'
];

const DEFAULTS = {
  BENEFICIARY_COOLDOWN_MINUTES: '15',
  TRANSFER_VELOCITY_MAX: '5',
  TRANSFER_DEST_HOURLY_MAX: '3',
  FRAUD_IP_BURST_MAX: '10',
  FRAUD_AMOUNT_ANOMALY_MULTIPLIER: '10',
  TRANSFER_FAIL_LOCKOUT_COUNT: '3',
  TRANSFER_FAIL_LOCKOUT_MINUTES: '30'
};

function parseCsv(value) {
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function toInt(name, value) {
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Invalid integer for ${name}`);
  }
  return parsed;
}

export function loadConfig() {
  const missing = REQUIRED.filter((key) => {
    const v = env[key] ?? DEFAULTS[key];
    return v === undefined || v === '';
  });
  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  const config = {
    appEnv: env.APP_ENV,
    providerName: env.BANKING_PROVIDER ?? 'anchor',
    providerFallback: env.BANKING_PROVIDER_FALLBACK ?? 'anchor',
    anchorBaseUrl: env.ANCHOR_BASE_URL,
    anchorApiKey: env.ANCHOR_API_KEY,
    anchorWebhookSecret: env.ANCHOR_WEBHOOK_SECRET,
    anchorAllowedIps: parseCsv(env.ANCHOR_ALLOWED_IPS),
    databaseEncryptionKeyId: env.DATABASE_ENCRYPTION_KEY_ID,
    beneficiaryCooldownMinutes: toInt('BENEFICIARY_COOLDOWN_MINUTES', env.BENEFICIARY_COOLDOWN_MINUTES ?? DEFAULTS.BENEFICIARY_COOLDOWN_MINUTES),
    transferSingleLimitKobo: toInt('TRANSFER_SINGLE_LIMIT_KOBO', env.TRANSFER_SINGLE_LIMIT_KOBO),
    transferVelocityMax: toInt('TRANSFER_VELOCITY_MAX', env.TRANSFER_VELOCITY_MAX ?? DEFAULTS.TRANSFER_VELOCITY_MAX),
    transferDestHourlyMax: toInt('TRANSFER_DEST_HOURLY_MAX', env.TRANSFER_DEST_HOURLY_MAX ?? DEFAULTS.TRANSFER_DEST_HOURLY_MAX),
    fraudIpBurstMax: toInt('FRAUD_IP_BURST_MAX', env.FRAUD_IP_BURST_MAX ?? DEFAULTS.FRAUD_IP_BURST_MAX),
    fraudAmountAnomalyMultiplier: toInt('FRAUD_AMOUNT_ANOMALY_MULTIPLIER', env.FRAUD_AMOUNT_ANOMALY_MULTIPLIER ?? DEFAULTS.FRAUD_AMOUNT_ANOMALY_MULTIPLIER),
    transferFailLockoutCount: toInt('TRANSFER_FAIL_LOCKOUT_COUNT', env.TRANSFER_FAIL_LOCKOUT_COUNT ?? DEFAULTS.TRANSFER_FAIL_LOCKOUT_COUNT),
    transferFailLockoutMinutes: toInt('TRANSFER_FAIL_LOCKOUT_MINUTES', env.TRANSFER_FAIL_LOCKOUT_MINUTES ?? DEFAULTS.TRANSFER_FAIL_LOCKOUT_MINUTES),
    port: toInt('PORT', env.PORT ?? '3000'),
    host: env.HOST ?? '127.0.0.1',
    jwtSecret: env.JWT_SECRET ?? '',
    payloadEncryptionSecret: env.PAYLOAD_ENCRYPTION_SECRET ?? '',
    corsAllowedOrigins: parseCsv(env.CORS_ALLOWED_ORIGINS ?? '')
  };

  if (!['development', 'uat', 'production'].includes(config.appEnv)) {
    throw new Error('APP_ENV must be development, uat, or production');
  }

  return Object.freeze(config);
}
