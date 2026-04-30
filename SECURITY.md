# Security Policy

## Supported versions

The latest main branch is the only supported version for security fixes.

## Reporting a vulnerability

Please do not open a public issue for sensitive security findings.

Instead, report issues through your preferred private security channel and include:

- A short summary of the issue
- The affected endpoint or component
- Steps to reproduce
- Expected impact
- Any suggested mitigation

## Safe handling rules

- Do not commit secrets, tokens, or customer data.
- Do not share real webhook signatures or API keys in tickets or logs.
- Keep `.env` local and use `.env.example` as the template.
