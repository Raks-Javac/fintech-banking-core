# Contributing

Thanks for helping improve Fintech Banking Core.

## Before you open a PR

- Keep changes focused and small.
- Do not commit secrets, `.env` files, or production data.
- Run the test suite before submitting:

```bash
npm test
```

## Style

- Prefer clear, explicit code over clever code.
- Keep architecture boundaries intact.
- Add or update tests when behavior changes.

## Security

- Never log secrets, tokens, or PII.
- Use the sample `.env.example` for local development.
- Rotate and replace placeholder values before real deployment.
