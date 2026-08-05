# Security Policy

## Secret Handling

Never commit real API keys, tokens, passwords, private keys, or cloud credentials.

Use `.env` for local development and platform secrets for deployment. Keep `.env.example` as documentation only.

If a secret is committed by mistake:

1. Revoke or rotate the secret immediately.
2. Remove it from Git history.
3. Check CI logs, deployment logs, and shared messages for copies.
4. Re-issue a least-privilege replacement secret.

## Image Host Hardening

For `img.bbetbw.com`, prefer these controls:

- HTTPS only.
- HSTS enabled.
- `X-Content-Type-Options: nosniff`.
- `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`.
- No directory listing.
- Only `GET` and `HEAD` on public image paths.
- Only approved image MIME types: `image/jpeg`, `image/png`, `image/webp`, and `image/gif`.
- No public write access.
- Supplier IP allowlist where practical.
- China mainland access block except approved supplier egress IPs, if required by the test scenario.

## Cloudflare Token Scope

Use separate tokens for separate tasks.

For WAF or DNS automation, grant only the exact zone and permissions needed. Avoid account-wide tokens and avoid tokens with edit access unless required.
