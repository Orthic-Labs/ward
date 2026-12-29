# Security

## Report privately

Email hello@orthiclabs.com. Do not put exploitable details, credentials or vault data in a public issue. Include the commit, steps that use synthetic data, what you expected and what happened.

## Supported versions

Ward is not released. Fixes target `main`. The cryptography review is not done: use only synthetic data.

## Web setup relay

`https://ward.orthiclabs.com/api/cf-setup/*` is the only non-static part of the web app. Cloudflare's management API (`api.cloudflare.com`) does not permit direct browser cross-origin calls, so this stateless same-origin relay forwards only the allowlisted Cloudflare resource-creation calls during account setup:

- **What passes through it:** only the user's own Cloudflare bearer token (either an OAuth access token revoked when setup ends, or a user-created API token that the user should delete in Cloudflare once setup finishes) and Cloudflare resource management calls (`GET /user/tokens/verify`, `GET /accounts`, `GET /accounts/:id/workers/subdomain`, `GET|POST /accounts/:id/d1/database`, `GET|POST /accounts/:id/r2/buckets`, `GET|PUT /accounts/:id/workers/scripts/ward-sync*`, `POST /accounts/:id/workers/scripts/ward-sync*/subdomain`).
- **What never passes through it:** no D1 SQL queries (the sync Worker applies its own schema migrations on first start), no Worker signing secrets (the sync Worker generates and stores its own signing secret), no master passwords, no Secret Keys, and no vault ciphertext.
- It never injects credentials of its own, accepts same-origin requests only (`Origin` + `Sec-Fetch-Site: same-origin`), is rate-limited at the Cloudflare edge (`http_ratelimit` rule on `orthiclabs.com`), stores nothing, and logs nothing.

## Licence

Ward is licensed under the Apache License 2.0 (see [LICENSE](LICENSE)), provided without warranty.
