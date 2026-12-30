# Ward web vault (W3-06, W3-08)

Standalone browser client for the Ward vault. Build and test status is in `docs/HANDOFF.md`. Design basis: `docs/pack-v2/03_Web_Vault.md`.

## Architecture

The page draws; the rules are Rust in `rightkit-vault-wasm` (lock, sync schedule, sign-up order, the account-service
requests, the recovery sheet, the list's tabs and search, import). `@rightkit/vault-web` loads it, carries requests and
keeps ciphertext in IndexedDB.

```text
UI thread (React, AppShell)                 vault worker (web/src/vault.worker.ts)
  ui/*, onboarding/*  -- typed messages -->   wasm vault core and SignUpMachine (keys in wasm memory)
  LockGuard, SyncTimer (wasm, no keys)        IndexedDB store, ciphertext only
```

- Sign-up: account, master password, recovery sheet, Connect Cloudflare in the same tab, first sync (`onboarding/SignUpFlow.tsx`).
  Sign-in: `onboarding/SignIn.tsx`. The account service is at `/api/account/v1` (contract C4).
- `lib/signup-store.ts` is the only browser storage the app's own code touches: the opaque sign-up record and, across the
  Cloudflare redirect, its sealed record and tab key.
- Not available until the C1 key derivation and vault format 3 land: creating a vault, opening it on a second browser,
  recovery, passkey unlock and pairing. The build refuses these in words; it substitutes nothing.

## Producing the wasm package (`web/pkg`)

`web/pkg` is generated and gitignored. `pnpm run wasm:build` (`rightkit-vault-wasm-build` in `@rightkit/vault-web`) builds it from the published crate
`rightkit-vault-wasm`; `pnpm run build:release` does that and then the web app. The import `rp-wasm` is resolved by the alias in
`vite.config.ts` to `pkg/rp_wasm.js` (`src/crypto/pkg.d.ts` declares only how it loads; its surface is typed in `@rightkit/vault-web`); there is
no npm dependency named `rp-wasm`, so no lockfile entry depends on generated files.

Pinning (script, not a workspace member: a pin crate fixes versions without touching the desktop workspace, its lockfile or
its dependency audit, and a script alone cannot lock transitive crates):

- `wasm/Cargo.toml` is its own workspace root and depends on one exact `rightkit-vault-wasm` version and `wasm-bindgen = "=0.2.130"`.
  `wasm/Cargo.lock` (committed) fixes every transitive crate; the build uses `--locked`. A version change is a reviewed edit of
  that one line plus the lockfile.
- rustc comes from the root `rust-toolchain.toml` (1.100.1). Target `wasm32-unknown-unknown`, `--release`, link argument
  `--max-memory=268435456` (256 MiB = `WASM_HEAP_CEILING_BYTES`), no threads, no `SharedArrayBuffer`. Home and checkout paths
  are remapped out of the binary.
- The `wasm-bindgen` CLI must be exactly 0.2.130 (the crate's dependency). The command refuses a different CLI, a lockfile
  whose `rightkit-vault-wasm` differs from the pin, and a lockfile whose `wasm-bindgen` differs from its pin. It installs nothing.
- Output: `rp_wasm.js`, `rp_wasm_bg.wasm`, `.d.ts`, and `wasm-build.json` (crate, version, CLI, memory cap, wasm SHA-256).
  Vite emits the `.wasm` as a content-hashed asset on the same origin; the CSP needs only `'wasm-unsafe-eval'`.
- The command and the crate are unbuilt; the `cargo build -p` of a registry dependency from the
  pin workspace is the one step to confirm on the first CI run.

Gate (G0-08 / W3-06): the shared fixtures must give identical ciphertexts, key wraps and encodings on native and wasm
targets, and the Argon2id benchmark must pass on supported browsers at the recorded parameters.

## Security headers

`strictStaticPolicy` of `scripts/web-csp.mjs` builds one policy from the origins `vite.config.ts` gives it, for both the meta tag and the generated `dist/_headers`. The
header policy is the meta policy plus `frame-ancestors 'none'`, which a meta tag cannot carry.

```text
default-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://*.workers.dev <VITE_SYNC_ORIGIN>; worker-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; manifest-src 'self'; require-trusted-types-for 'script'; trusted-types rightkit-worker; frame-ancestors 'none'
```

- No inline script or style (so no hashes are needed), no eval, no third-party origin. `form-action 'none'`: every form is
  handled in script with `preventDefault`.
- Trusted Types: `require-trusted-types-for 'script'` with `trusted-types rightkit-worker` allows only `@rightkit/vault-web`'s
  cached same-origin `createTrustedWorker` policy (`WORKER_TRUSTED_TYPE_POLICY = "rightkit-worker"`) for dedicated Worker
  construction (`web/src/lib/vault-web.ts` and `web/src/enroll/client.ts`). No other policy may be created, `*` and
  `'allow-duplicates'` are forbidden, and the app uses no `innerHTML`.
- `connect-src` is `'self'` (the same-origin wasm fetch), `https://*.workers.dev` (the person's own sync Worker, pinned to
  one exact origin at run time by `@rightkit/vault-web`) and, when set, the build's `VITE_SYNC_ORIGIN` (a bare https
  origin). Nothing at run time, from storage, URL or user input, can widen the policy.
- In dev the same policy adds only the Vite HMR websocket and omits Trusted Types. For a CSP-faithful run use `pnpm run build:release`
  and serve `dist/` over locally trusted `.localhost` HTTPS with `scripts/local-https.mjs` (never plain `http://` or `127.0.0.1`).
  The real response headers must be probed in local HTTPS, staging, and production with `scripts/verify-live.mjs`.

## Local `.localhost` HTTPS development (with `mkcert` + Rust `rightkit-vault-sync-server` selfhost)

Do **not** test sync, WebAuthn PRF, or Safari Workers over `http://127.0.0.1`. Front both the built static web vault and
the local Rust `rightkit-vault-sync-server` self-host binary with locally trusted `.localhost` TLS certificates so build-time
`VITE_SYNC_ORIGIN` CSP, Trusted Types, Safari module workers, CORS allow-lists, and WebAuthn RP IDs match production:

1. **Install local CA and issue `.localhost` certs** (stored inside gitignored `web/.cache/local-tls/`):
   ```bash
   mkcert -install
   mkdir -p web/.cache/local-tls
   mkcert \
     -cert-file web/.cache/local-tls/ward.localhost.pem \
     -key-file  web/.cache/local-tls/ward.localhost-key.pem \
     vault.ward.localhost api.ward.localhost
   ```
2. **Start the local Rust `rightkit-vault-sync-server` binary** on loopback HTTP (`127.0.0.1:8787`), advertising the exact HTTPS API origin and allow-listing only the vault origin:
   ```bash
   SELFHOST_DATA_DIR=/tmp/ward-selfhost-dev \
   SELFHOST_HOST=127.0.0.1 \
   SELFHOST_PORT=8787 \
   SELFHOST_PUBLIC_ORIGIN=https://api.ward.localhost:8444 \
   WEB_ORIGINS=https://vault.ward.localhost:8443 \
   ALLOWED_APPS=ward \
   RECOVERY_APP=ward \
   SYNC_JWT_SECRET="$(openssl rand -hex 32)" \
   rightkit-vault-sync-server
   ```
3. **Build the web vault pinned to the HTTPS API origin and verify `dist/`**:
   ```bash
   cd web
   VITE_SYNC_ORIGIN=https://api.ward.localhost:8444 \
   VITE_BUILD_COMMIT="$(git rev-parse --short HEAD)" \
   pnpm run build:release
   bash scripts/check-dist.sh
   ```
4. **Serve `web/dist/` and terminate TLS for `api.ward.localhost`** (applies `web/dist/_headers` verbatim and serves `.wasm` as `application/wasm`):
   ```bash
   node scripts/local-https.mjs
   ```
   Open `https://vault.ward.localhost:8443` in Chrome, Safari, and Edge.
5. **Verify live delivery integrity and security headers against `dist/build-manifest.json` and `dist/_headers`**:
   ```bash
   NODE_EXTRA_CA_CERTS="$(mkcert -CAROOT)/rootCA.pem" \
     node scripts/verify-live.mjs --origin https://vault.ward.localhost:8443 --dist dist
   ```
   Against a production Cloudflare deployment, run the same command without `NODE_EXTRA_CA_CERTS`:
   ```bash
   node scripts/verify-live.mjs --origin https://vault.<owned-domain> --dist dist
   ```

## Deployment (W3-09)

Source and build only; nothing here has been deployed or tested against a live host.

**Origin.** Serve from a dedicated origin, for example `https://vault.<owned-domain>`: not a path, not a shared parent with
other apps, no other site on the same registrable origin or on a subdomain that can set cookies for it. IndexedDB, the worker
and the CSP all assume the origin holds only this app. The sync Worker lives on a different origin: the person's own
`*.workers.dev` address, or the `VITE_SYNC_ORIGIN` of the build (`api.<owned-domain>`).

**Build.** `VITE_SYNC_ORIGIN=https://api.<owned-domain> VITE_BUILD_COMMIT=<commit> pnpm run
build:release`, then `bash scripts/check-dist.sh`; `go test -run ^TestWeb ./checks` in `qa-e2e/go` proves on copies that it refuses an unsafe site. The workflow `.github/workflows/web.yml` builds without a sync origin, so its
artifact has no network access and is only a check. Output in `dist/`: `index.html` (CSP meta tag, SHA-384 `integrity` on every script and
stylesheet tag), `assets/*` (content-hashed names, immutable), `_headers`, and `build-manifest.json`. `publicDir` is off, so
every shipped file is a build output.

**Provenance.** `build-manifest.json` lists every file in `dist/` except itself with SHA-256 and size, plus the source commit,
sync origin, CSP and package version. It has no timestamp. `check-dist.sh` verifies it against `dist/` and writes the manifest's
own SHA-256 beside it. Before a release, compare that hash, built from the reviewed commit, with what the host serves
(`curl` each `path`, `sha256sum`, compare). Signed provenance (attestation of the artifact) is not added yet.

**Required response headers** on every response (the generated `dist/_headers` is the Cloudflare Workers Static Assets form;
copy the same names and values to any other host):

| Header | Value |
| --- | --- |
| `Content-Security-Policy` | the header policy above (from `_headers`; never hand-edited) |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Cross-Origin-Embedder-Policy` | `require-corp`. Not needed for wasm memory (no threads, no `SharedArrayBuffer`); it makes the page cross-origin isolated and the app loads nothing cross-origin that it would break. Drop it only if a measured problem appears |
| `Cross-Origin-Resource-Policy` | `same-origin` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `no-referrer` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), clipboard-read=(self), clipboard-write=(self)` (open camera only for a deliberate QR pairing path) |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` |
| `X-Frame-Options` | `DENY` (older browsers; `frame-ancestors` is the real control) |
| `Cache-Control` | `no-cache` for HTML, `public, max-age=31536000, immutable` for `/assets/*` |

The `.wasm` must be served as `application/wasm`. No CDN feature that rewrites HTML or script (minify, injected analytics,
email obfuscation) may be on.

**Rollback.** Every release is a manifest plus its `dist/`. To roll back, redeploy the previous release's artifact (same
manifest, same hashes) from CI, not a rebuild; then run the manifest comparison above against the live origin. Hashed asset
names mean old and new assets never collide, and HTML is revalidated, so clients move on their next load. Keep at least the
previous two artifacts. The worker API must stay compatible with the previous web release, or the API is rolled back first.

**Session and CSRF model** (a rule the sync client, not yet wired, must keep). The web app has no cookies and no server session: `document.cookie` is never used, no request sets
`credentials: "include"`, and the vault origin sets none. A sync bearer token is obtained by the enroll or sign-in flow, held in
worker memory only (never `localStorage`, `sessionStorage`, IndexedDB or the URL), and lost on lock, page hide or worker
termination. Requests carry it in an `Authorization` header from script, which a cross-site page cannot cause the browser to
add, so classic CSRF has nothing to ride on. The sync worker must therefore accept bearer tokens only (no cookie
authentication), answer CORS with an explicit allow-list of this one origin, and never reflect `Origin`.

## Threat notes

- XSS, a malicious update, a hostile extension or a compromised origin is total compromise after unlock. The worker
  boundary limits accidental exposure only; it is not a defence against code running in the page.
- Hence: dedicated origin, strict CSP, no third-party script, no remote fonts or icons, bundled CSS, text-only rendering,
  and (W3-09) immutable hashes and provenance. No zero-knowledge claim is made against compromised client code.
- JavaScript strings cannot be wiped; revealed values and copied passwords are best effort. Termination of the worker
  frees the wasm heap, which the core zeroes, but the browser may keep pages until reuse.
- Clipboard clear only wipes if the clipboard still holds what this page copied; a refused read leaves it alone.
- Storage eviction means re-enroll or recover. The worker refuses to enroll when a header already exists.
