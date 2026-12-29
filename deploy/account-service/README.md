# Ward account service (Orthic's Cloudflare)

The level-1 account on `ward.orthiclabs.com`: it finds a user's vault and can open nothing. The code and its Worker template are in RightKit, `crates/rightkit-account-service`. Deploying it, registering the OAuth clients and making the Cloudflare client public are Adrian's to trigger. Nothing here has been deployed.

Connecting Cloudflare has been tested only against a scripted API. It has not run against a real account, and its CPU time on a Worker is unmeasured.

## Values

| Setting | Kind | Ward's value |
|---|---|---|
| Route | route | `ward.orthiclabs.com/api/account/*` |
| `DB` | D1 database | `ward-account-db` |
| `BUNDLE` | R2 bucket | `ward-vault-bundle`: the packaged vault Worker and its `manifest.json` |
| `TICKET_SIGNING_KEY` | secret | 64 hex characters of randomness, made once |
| `WEB_ORIGIN` | var | `https://ward.orthiclabs.com` |
| `CF_CLIENT_ID` | var | the registered Cloudflare OAuth client |
| `CF_REDIRECT_URIS` | var | the web app's connect page, and any native redirect |
| `GOOGLE_CLIENT_IDS`, `APPLE_CLIENT_IDS` | var | empty leaves that sign-in off |

The Cloudflare client asks for `account-settings.read, memberships.read, workers-scripts.read, workers-scripts.write, d1.read, d1.write, workers-r2.read, workers-r2.write`, without `offline_access`. These names are not yet proven against a real account.

## Deploy

From the RightKit checkout, with the values above filled into a copy of `crates/rightkit-account-service/wrangler.toml` that is not committed:

1. Upload the packaged `rightkit-vault-sync-worker` and its `manifest.json` to the `BUNDLE` bucket (format in the crate's README). The web app pins the same SHA-256 values.
2. Build for `wasm32-unknown-unknown` and package with `rightkit-vault-sync-worker/scripts/package-worker.mjs`.
3. `wrangler d1 migrations apply DB --remote --config <copy>`
4. `wrangler secret put TICKET_SIGNING_KEY --config <copy>`
5. `wrangler deploy --config <copy>`

Changing `TICKET_SIGNING_KEY` stops every existing vault from accepting tickets until it is upgraded with the new public key.

## What a dump of the database shows

Per account: an id, a login (`email:…`, `google:…` or `apple:…`), the vault's address, and for email sign-in a salted check value and optionally the authenticator seed. Otherwise only expiring counters and used-once ids.
