# img.bbetbw.com

Private image URL test assets for supplier backend upload and preview checks.

## Purpose

This repository is for managing scripts, notes, and configuration templates related to the `img.bbetbw.com` image host.

The image host is intended for approved sample image URLs only. Do not store production secrets, customer data, credentials, contracts, identity documents, or internal screenshots in this repository or in test image assets.

## Security Rules

- Keep the repository private unless there is a clear reason to publish it.
- Store real API keys and tokens in `.env` or a secret manager, never in Git.
- Keep `.env.example` as a template with empty values only.
- Use high-entropy image paths and avoid meaningful business names in URLs.
- Allow public read only for approved image objects.
- Block upload, delete, and admin operations from the public image host.
- Prefer Cloudflare WAF allowlists for supplier backend IPs.
- Add `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet` on image responses.

## Recommended Layout

```txt
src/       Application or utility source code
scripts/   Operational scripts
docs/      Security notes and runbooks
```

## Local Environment

Create a local `.env` file from the template:

```bash
cp .env.example .env
```

Then fill in real values locally. Do not commit `.env`.
