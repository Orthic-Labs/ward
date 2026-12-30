# Deploy Your Own Ward Sync Service on Cloudflare

Orthic hosts no user vaults and no sync servers. If you want your devices (Mac, Windows, iPhone, and optional Web Vault) to sync encrypted vault changes, you deploy a personal, single-owner sync service into **your own free Cloudflare account**.

Your sync service stores only end-to-end encrypted ciphertext and signed device-roster metadata. Cloudflare never receives your master password or plaintext vault items.

> All Worker source code, SQL migrations, and deployment automation live in RightKit's `rightkit-vault-sync-worker` crate (`crates/rightkit-vault-sync-worker`). This directory holds Ward's naming configuration (`ward-cloudflare.json`) and instructions only.

> This is the **manual command-line deploy** only. Setup from the web vault does not use `ward-cloudflare.json`: it creates its own Worker on `workers.dev`, with no custom domain and none of the secrets below. The build pinned today names that Worker `ward-sync`.

## What gets created in your Cloudflare account

The one-command deployment creates a single-owner, free-plan-sized footprint:

- **1 Cloudflare Worker** (`ward-sync-api`) running `rightkit-vault-sync-worker` (Rust `wasm32` bundle) in `single-owner` mode.
- **1 D1 database** (`ward-sync-db`) storing encrypted operation logs, signed device roster, checkpoints, and recovery verifier metadata (within Cloudflare's 500 MB free-plan D1 limit).
- **1 R2 bucket** (`ward-sync-blobs`) storing sealed item attachments (within Cloudflare's 10 GB free-plan R2 tier).
- **2 generated Worker secrets** (`SYNC_JWT_SECRET` and a one-time `ENROLMENT_CLAIM_SECRET`), uploaded directly to Cloudflare and never committed to disk in `wrangler.toml`.

## Prerequisites

1. A free [Cloudflare account](https://dash.cloudflare.com/) with Workers, D1, and R2 enabled.
2. Node.js 22+ and `wrangler` authenticated to your Cloudflare account (`npx wrangler login`, or a `CLOUDFLARE_API_TOKEN` scoped to Workers Scripts, D1, and R2).
3. A domain managed in Cloudflare DNS (recommended) so your sync API and optional Web Vault run on **separate origins**:
   - Sync API: `https://api.<your-domain>`
   - Web Vault (optional): `https://vault.<your-domain>`
   *(For initial testing before connecting a domain, you may pass `--workers-dev` instead of `--domain`.)*
4. RightKit's `crates/rightkit-vault-sync-worker` release bundle or checkout (referred to below as `$SYNC_WORKER_DIR`), with the Gate-built WASM packaged into `$SYNC_WORKER_DIR/build/index.js` via `scripts/package-worker.mjs`.

## 1. One-command deploy

From your terminal, run RightKit's deploy CLI parameterized with Ward's config file:

```sh
node "$SYNC_WORKER_DIR/scripts/cf-deploy.mjs" deploy \
  --config deploy/cloudflare/ward-cloudflare.json \
  --domain your-domain.com
```

Add `--dry-run` first if you want to preview the generated single-owner `wrangler.generated.toml` and exact Wrangler commands without making changes.

When the deploy finishes, the CLI prints:

- Your **Service URL** (for example `https://api.your-domain.com`) and its health endpoint (`/v2/sync/health`).
- Your **one-time first-device enrolment claim secret**.

## 2. Claim the deployment with your first device

A fresh deployment refuses all sync traffic (`403 deployment_unclaimed`) until your first device claims it using the one-time enrolment claim secret (`POST /v2/owner/claim`).

- Unauthenticated visitors who discover your Worker URL cannot claim it (`401 claim_refused`).
- Once your first device completes claiming, the deployment permanently locks to your account and root device in D1 (`v2_deployment_owner`). Any later claim attempt is rejected (`409 deployment_already_claimed`), even if someone later finds the claim secret.
- After claiming, discard the one-time claim secret. Your devices automatically authenticate using short-lived (10-minute) bearer tokens signed via their enrolled Ed25519 keys (`/v2/device/challenge` and `/v2/device/session`). Cookies are never used.

### Browser sign-in

A browser with no enrolled device reads the vault only when it holds both an access ticket from the Ward account service and a proof made from the master password (`/v2/auth/challenge`, then `/v2/auth/prove`). Tickets are checked against the Worker var `ACCESS_TICKET_PUBLIC_KEY`, the account service's Ed25519 public key in hex. Without it this sign-in is off and devices are unaffected. A vault claimed before these routes existed registers its sign-in key from an enrolled device after the upgrade.

## 3. Separate origins for the optional Web Vault

Per Ward's origin-isolation rules, the sync API (`api.`) and the static Web Vault (`vault.`) **must** live on separate origins:

- The Worker's `WEB_ORIGINS` is locked to the single exact `https://vault.<your-domain>` origin (never `*`, never reflecting arbitrary `Origin`, never allowing cookies/credentials).
- When building and hosting the Ward Web Vault static bundle on Cloudflare Pages (`ward-web-vault` attached to `vault.<your-domain>`), set `VITE_SYNC_ORIGIN=https://api.<your-domain>` at build time so the bundle's Content Security Policy permits connections only to your API origin.

## 4. Upgrade without data loss (and rollback)

When a new version of `rightkit-vault-sync-worker` is released:

```sh
node "$SYNC_WORKER_DIR/scripts/cf-deploy.mjs" upgrade \
  --config deploy/cloudflare/ward-cloudflare.json \
  --state-dir .sync-deploy/ward-sync-api
```

Upgrades apply additive D1 migrations **first**, then deploy the updated Worker and verify `GET /v2/sync/health`. If you ever need to revert Worker code to the previous deployment:

```sh
node "$SYNC_WORKER_DIR/scripts/cf-deploy.mjs" rollback \
  --config deploy/cloudflare/ward-cloudflare.json \
  --state-dir .sync-deploy/ward-sync-api
```

Additive D1 schema migrations stay intact on rollback so no synced vault data is lost.

## 5. Back up and restore your deployment's ciphertext

You can export a SHA-256-verified snapshot of your deployment's encrypted database tables and sealed R2 attachments (`rightkit-sync-backup/1`) and restore it into a fresh Cloudflare deployment:

```sh
# Export ciphertext backup (set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID to include R2 attachments)
node "$SYNC_WORKER_DIR/scripts/cf-deploy.mjs" backup \
  --config deploy/cloudflare/ward-cloudflare.json \
  --mode cloudflare \
  --state-dir .sync-deploy/ward-sync-api \
  --out ./ward-sync-backup

# Restore into a freshly deployed empty service (verifies every checksum, hash chain, and checkpoint floor first)
node "$SYNC_WORKER_DIR/scripts/cf-deploy.mjs" restore \
  --config deploy/cloudflare/ward-cloudflare.json \
  --mode cloudflare \
  --state-dir .sync-deploy/ward-sync-api-new \
  --in ./ward-sync-backup
```

Note: A deployment ciphertext backup preserves your server's encrypted sync log and device roster, **not** your encryption keys. Always keep your **Ward Recovery Kit** and master password safe.

## Free-plan sizing and sync polling

Ward v1 uses **adaptive client polling** (`GET /v2/sync/log?after=<cursor>`) while a device is unlocked and active — not server-side push hints or Durable Object WebSockets.

- A personal account with 2–5 devices polling only while unlocked uses roughly 1,500–5,000 requests/day (< 5% of Cloudflare's 100,000 requests/day free allowance) and 6 D1 statements per poll (well below the 50-statement free-plan cap).
- Staying on D1 + R2 alone keeps your deployment free-plan friendly and keeps zero push-token metadata on Cloudflare.
