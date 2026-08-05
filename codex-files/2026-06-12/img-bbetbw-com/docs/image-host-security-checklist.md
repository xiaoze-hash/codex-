# Image Host Security Checklist

Use this checklist before sharing test image URLs with a supplier backend.

## DNS and TLS

- DNS is proxied through Cloudflare.
- Origin IP is not directly exposed.
- HTTPS works with a valid certificate.
- HTTP redirects to HTTPS.
- HSTS is enabled after HTTPS is confirmed stable.
- CAA records restrict certificate issuance.
- DNSSEC is enabled if operationally feasible.

## Resource Behavior

- Image files return the correct `Content-Type`.
- Non-image extensions return `404` or are blocked.
- Directory paths return `404`.
- `GET` and `HEAD` are allowed.
- `POST`, `PUT`, `PATCH`, and `DELETE` are blocked.
- Object names use high-entropy hashes.
- URLs do not contain customer names, supplier names, ticket numbers, or internal project names.

## Anti-Indexing

- `robots.txt` includes `Disallow: /`.
- Image responses include `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`.
- Optional: add `noimageindex` if compatible with your testing needs.

## Access Control

- Public read is limited to `/approved/` image paths.
- Upload/admin endpoints are not on `img.bbetbw.com`.
- Supplier egress IPs are allowlisted when known.
- China mainland traffic is blocked unless it comes from approved supplier IPs.
- Rate limiting is enabled for repeated 404s and high request volume.

## Secret Safety

- `.env` is ignored by Git.
- `.env.example` contains no real values.
- Cloudflare/R2/API tokens are least privilege.
- Tokens are rotated after testing or supplier onboarding.
