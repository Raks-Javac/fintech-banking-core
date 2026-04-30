# Fintech Banking Core

Provider-agnostic banking backend for fintech teams that need a secure, auditable starting point for customer onboarding, KYC, accounts, transfers, bills, webhooks, and double-entry ledgering.

This repo is designed for teams that want:

- Clean architecture boundaries
- UAT-only Swagger/OpenAPI docs
- Encrypted payload handling
- Idempotent financial mutations
- Webhook-driven source of truth processing
- OWASP-aligned security controls

## Why this project exists

The goal is to provide a production-minded banking backend that can start on Anchor and later support another provider without rewriting the application or domain layers.

## Features

- Individual and business customer onboarding
- KYC verification
- Deposit account creation
- NIP, book, and bulk transfers
- Bill payment flows
- Counterparty and blacklist management
- Webhook processing with replay protection
- Double-entry ledger entries
- UAT-only dev token and crypto helpers for manual testing
- Encrypted request and response envelopes
- Sliding-window rate limiting
- Idempotency keys for mutating operations

## Security posture

This codebase follows OWASP guidance and keeps sensitive data out of logs and responses.

Recommended references:

- OWASP Top 10: https://owasp.org/Top10/
- OWASP Top 10 project repository: https://github.com/OWASP/Top10

## Anchor integration

Anchor documentation used by this project:

- Developer onboarding: https://docs.getanchor.co/docs/developer-onboarding-to-anchor-api
- Getting started: https://docs.getanchor.co/reference/getting-started-with-the-api

The application expects these Anchor environment variables:

- `ANCHOR_BASE_URL`
- `ANCHOR_API_KEY`
- `ANCHOR_WEBHOOK_SECRET`
- `ANCHOR_ALLOWED_IPS`

## Local setup

1. Copy the sample environment file.
2. Fill in your local development values.
3. Start the API in UAT mode.

```bash
cp .env.example .env
npm run uat
```

Swagger is available only when `APP_ENV=development` or `APP_ENV=uat`:

- `http://127.0.0.1:4010/docs`
- `http://127.0.0.1:4010/openapi.json`

## Dev token

For local testing, you can mint a temporary JWT:

```bash
npm run dev:token -- --sub dev-user-1 --role ADMIN --ttl 60
```

Or use the UAT-only Swagger endpoint:

- `POST /auth/dev-token`

## Crypto helpers

For manual payload testing in UAT or development, the API exposes:

- `POST /crypto/encrypt`
- `POST /crypto/decrypt`

The encrypted contract is:

```json
{
  "data": "encrypted-payload"
}
```

## Environment variables

Use secrets managers in real environments. Do not commit real keys.

Required:

- `ANCHOR_BASE_URL`
- `ANCHOR_API_KEY`
- `ANCHOR_WEBHOOK_SECRET`
- `ANCHOR_ALLOWED_IPS`
- `DATABASE_ENCRYPTION_KEY_ID`
- `APP_ENV`
- `BENEFICIARY_COOLDOWN_MINUTES`
- `TRANSFER_SINGLE_LIMIT_KOBO`
- `TRANSFER_VELOCITY_MAX`
- `TRANSFER_DEST_HOURLY_MAX`
- `FRAUD_IP_BURST_MAX`
- `FRAUD_AMOUNT_ANOMALY_MULTIPLIER`
- `TRANSFER_FAIL_LOCKOUT_COUNT`
- `TRANSFER_FAIL_LOCKOUT_MINUTES`
- `JWT_SECRET`

Optional:

- `PAYLOAD_ENCRYPTION_SECRET`
- `CORS_ALLOWED_ORIGINS`
- `BANKING_PROVIDER`
- `BANKING_PROVIDER_FALLBACK`

## Scripts

- `npm run uat` - start the app with local env values
- `npm run dev` - same as UAT for local development
- `npm run dev:token` - print a temporary JWT
- `npm test` - run the test suite

## Project structure

- `src/domain` - entities, value objects, and domain rules
- `src/application` - orchestration and service contracts
- `src/infrastructure` - providers, crypto, idempotency, rate limiting, logging
- `src/api` - HTTP layer, middleware, and OpenAPI docs
- `test` - unit and integration-style tests

## License

MIT. See [LICENSE](LICENSE).
