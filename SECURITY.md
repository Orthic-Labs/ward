# Security

## Report privately

Email hello@orthiclabs.com. Do not put exploitable details, credentials or vault data in a public issue. Include the commit, steps that use synthetic data, what you expected and what happened.

## Supported versions

Ward is not released. Fixes target `main`. The cryptography review is not done: use only synthetic data.

## Web setup relay

`https://ward.orthiclabs.com/api/cf-setup/*` is the only non-static part of the web app. Cloudflare's management API (`api.cloudflare.com`) does not permit direct browser cross-origin calls, so this stateless same-origin relay forwards only the allowlisted Cloudflare setup paths and methods for the few seconds account setup takes.

- It requires the user's own Cloudflare bearer token on every request and never injects credentials of its own.
- It accepts same-origin requests only and rate-limits callers to prevent open-proxy abuse.
- It stores nothing and logs nothing: no token, no account ID, no request body, and no response body.
- Vault data, master passwords, and Secret Keys never pass through this relay.

## Licence

Ward is licensed under the Apache License 2.0 (see [LICENSE](LICENSE)), provided without warranty.
