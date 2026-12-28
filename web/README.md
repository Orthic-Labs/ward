# Ward web vault (W3-06, W3-08)

Standalone browser client for the Ward vault. It has never run in a browser; build and
test status is in `docs/HANDOFF.md`. Design basis: `docs/pack-v2/03_Web_Vault.md`.

## Architecture

```text
UI thread (React)                     vault worker (web/src/vault.worker.ts)
  ui/*  ---- typed messages ---->      wasm vault core (keys live in wasm memory)
  no key bytes, no ciphertext          decrypted search index (titles, user names, origins)
  lib/vault-web.ts (Worker handle)     IndexedDB store, ciphertext only (package store.ts, idb.ts)
```

- `@rightkit/vault-web` `src/types.ts` names the record format of `rightkit-password-vault/2`: Argon2id bounds, the HKDF label
  (`rightkit-password-vault/1 account-unlock-key`, salt = Secret Key, info adds the account id), XChaCha20-Poly1305
  envelopes (24-byte nonce, hex), and the AAD tuple (domain `rightkit-password-vault/2 revision`, vault id, purpose,
  collection id, item id, revision id, epoch). These are constants for validation and documentation. The Rust core
  builds and checks every AAD; the browser never seals or opens anything itself.
- `@rightkit/vault-web` `src/wasm.ts` is the JS to WebAssembly boundary and the typed `VaultCoreAdapter`. The app's loader imports `rp-wasm` and loads it
  once per worker, checks `WASM_ABI_VERSION`, refuses a KDF cost the browser cannot allocate (never lowers it), and
  traps on a heap above `WASM_HEAP_CEILING_BYTES` (256 MiB) or more than `MAX_REVISIONS` records.
- `src/crypto/pkg.d.ts` is the exact surface the wasm package must export. Strings cross as JSON, bytes as `Uint8Array`,
  and no function returns key material.
- `src/vault.worker.ts` starts the package's worker, which owns the session. Commands (the package's `protocol.ts`): `status`, `enroll`, `unlock`, `unlock_prf`, `lock`,
  `query_metadata`, `get_item`, `collections`, `save_item`, `delete_item`, `prepare_reveal`, `totp`, `generate`,
  `acknowledge_revision`, `sync.pass`, `recovery.prepare`, `recovery.finish`, `recovery.saved`. A write is persisted before the UI hears success; if storage fails the session is dropped.
- Lock = `VaultClient.lock()` terminates the worker (keys, index and wasm heap go with the thread) after the clipboard
  is cleared if still ours. Locks fire on the Lock button, 5 minutes idle (rechecked on resume and visibility change),
  `pagehide`, back-forward restore, and a `BroadcastChannel` message that carries only the word `lock`.
- The package's `store.ts` over `idb.ts`: IndexedDB with six stores (vault header, collections, revisions, pending ops, sync cursors, sync records).
  Every record is shape-checked on write and read against an allowlist of fields, so a plaintext field is refused.
  No search index, title, user name or secret is ever stored. No `localStorage` or `sessionStorage` use.
- `src/ui/*`: unlock or enroll with a one-time Emergency Kit screen, list and search (ids and row text from the worker),
  item view with explicit reveal (20 s) and copy (30 s verified clear, same code and numbers as the desktop), create and
  edit (untouched secrets are carried over inside the worker), generator (runs in the worker), lock button and a
  devices page stub. Text is rendered as text; origins are never links.
- Wording is shared from the desktop `src/copy.ts` (a plain object with no imports) through the `@desktop/copy` alias.
  `web/src/ui/clipboard.ts` binds the browser's clipboard to the rule in `@rightkit/vault-ui`. `@rightkit/react-shell` and `platform-ui` are not
  used (react-shell has Tauri peer dependencies); the UI is plain HTML and bundled CSS using the desktop `--rk-*` names.
  `@rightkit/theme` is a dev dependency only for `pnpm run brand:sync`.

A temporary session never stores the Secret Key, so every password unlock asks for it as well as the password
(03_Web_Vault.md section 5.5). Passkey (WebAuthn PRF) remembered-browser unlock (`unlock_prf`, `PRF_UNLOCK_WIRED = true`)
is wired in source over `@rightkit/vault-web` with password + Secret Key always remaining available as fallback when PRF is
unsupported, cancelled, or stale.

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
default-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src <VITE_SYNC_ORIGIN>; worker-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; manifest-src 'self'; require-trusted-types-for 'script'; trusted-types rightkit-worker; frame-ancestors 'none'
```

- No inline script or style (so no hashes are needed), no eval, no third-party origin. `form-action 'none'`: every form is
  handled in script with `preventDefault`.
- Trusted Types: `require-trusted-types-for 'script'` with `trusted-types rightkit-worker` allows only `@rightkit/vault-web`'s
  cached same-origin `createTrustedWorker` policy (`WORKER_TRUSTED_TYPE_POLICY = "rightkit-worker"`) for dedicated Worker
  construction (`web/src/lib/vault-web.ts` and `web/src/enroll/client.ts`). No other policy may be created, `*` and
  `'allow-duplicates'` are forbidden, and the app uses no `innerHTML`.
- `connect-src` has the sync worker origin only from the build environment variable `VITE_SYNC_ORIGIN` (a bare https origin;
  empty means no network). Nothing at runtime, from storage, URL or user input, can change it.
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
and the CSP all assume the origin holds only this app. The sync worker lives on a different origin (`api.<owned-domain>`) and
is the only cross-origin `connect-src`.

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

## W3-07 enrollment and unlock (`src/enroll/`, source only, unrun)

A second worker (`enroll/worker.ts`, `ward-enroll`) holds pairing and recovery sessions, the roster check and the
passkey record. It is terminated on lock, page hide and leaving a flow. The vault worker is untouched except the one
`unlock_prf` command below. The UI thread never loads wasm (`messages.ts` is wasm-free).

**Pairing, browser = new device** (`NewDeviceSession` of rightkit-vault-sync). Invitation `RPI1~account~slot~secret` from the
desktop only keeps strangers out of a relay mailbox. 1 keys generated in wasm, `request` (with commitment) posted. 2 `offer`
(approver, root device id, nonce) in, `reveal` out, six-digit code shown. 3 the person TYPES the other device's code
(never pre-filled, never yes/no), three tries, the core burns the session on the third miss. 4 only then is the approver's
`draft` countersigned; an early draft is held, any other out-of-order message ends the session. 5 `bundle` = signed roster +
sealed keys; the core replays the roster from the root pinned by the confirmed offer, requires this device enrolled by the
paired approver with the countersigned proof, and opens the bundle bound to the transcript. 6 password + Secret Key: the core
unwraps the header's root key and requires it to equal the sealed one; only then device record (sealed device keys, roster
pin) and the vault header are written, then the vault worker unlocks with the same inputs. Nothing from the relay is trusted
before step 5; a relay can stall, not steer.

**Recovery**: the code is a derivation input only. The core derives a lookup id and an Ed25519 key; the browser signs a
server challenge bound to account, audience and expiry (`recovery_failed` is uniform, lookups rate-limited server-side). Or a
WebAuthn assertion (UV required, origin, challenge and flags checked locally too). Bundle is verified against the kit's anchor
and generation floor. A NEW recovery code is shown first; only after "saved" is the old one consumed (`recover_commit`: server
enrollment first, local write second).

**Passkey (PRF)**: offered on `DevicesPage` only while unlocked and after a fresh password + Secret Key entry that opens a core inside the
enroll worker (the only core that may `sealForPrf`). Create credential (`prf: {}`, UV required), real assertion, seal root key
+ device keys and a canary under HKDF(PRF output, salt, account/device/credential/purpose/version), then a SECOND ceremony must
open the canary and the real envelope against the stored vault. Nothing is stored before both pass. Only credential id, two
salts and the envelope are stored; the PRF output is zeroed on every path. `PRF_UNLOCK_WIRED` in `enroll/config.ts` is `true`:
`vault.worker.ts` passes `enrollDatabase` to `@rightkit/vault-web` `startVaultWorker` (which serves `unlock_prf`), and
`UnlockScreen.tsx` binds `createPrfUnlock` while keeping the password + Secret Key form visible whenever PRF is unsupported,
cancelled, or stale (`stale_prf`).

**Lock and revoke**: `enroll/revocation.ts` (`reconcileRoster`, `serverSaysRevoked`) is for the sync layer. A revocation is
believed only from the signed roster replayed against the pin. Order: marker, then device material, then vault ciphertext;
`RevokedGate` refuses to render unlock while the marker exists, finishes an interrupted wipe, and re-checks status when another
tab broadcasts a lock. A roster missing this device
or older than the pin is refused with no wipe. SyncPanel locks on the core's `self_revoked` refusal and calls
`serverSaysRevoked` on an `auth` status only when the server answered 401 or 403; no answer locks nothing. Each `ok` or
`self_revoked` pass carries the verified `roster`, which SyncPanel gives to `reconcilePass`. The server answers a revoked
device with a refusal and no roster, as the architecture says (a revoked device cannot sync), so that browser is locked. It is
wiped only when the revocation lands during a pass; rotate the credentials a lost browser held.

### W3-07 status

1. `unlock_prf` is wired end-to-end across `crates/rightkit-vault-wasm` (ABI 5 `vault_open_with_prf`), `@rightkit/vault-web`
   (`openVaultWithPrf`, `unlock_prf`, `VaultSession.unlockPrf`, `createPrfUnlock`), `web/src/vault.worker.ts`, and
   `web/src/ui/UnlockScreen.tsx` (`PRF_UNLOCK_WIRED = true`).
2. Worker routes `/v2/pair/*` and `/v2/recovery/*` are in `@rightkit/sync-worker`; end-to-end live browser verification over
   local `.localhost` HTTPS and Cloudflare deployment remains to be executed once Lane H publishes `@rightkit/vault-web`.

## Wired and pending

Wired in source (unrun): worker and protocol, storage adapter, wasm boundary types, UI screens, lock handling, CSP.

Pending:

- The wasm package build is scripted but unrun, and its cross-target vectors are not run. Without `web/pkg` the build does not resolve `rp-wasm`.
- Sync: `sync.pass` is wired to the Sync button and needs a build with a sync origin; unrun. `export_encrypted`, import and
  conflict UI are not built.
- Enrollment and sign-in (W3-07): paired transfer, recovery, independent authenticator, PRF remembered browser, signed
  roster. The devices page is a stub. Today a vault can only be created fresh in the browser; there is no way to join an
  existing account.
- Fresh verification for export, high-risk reveal and enrollment; `totp` depends on the core exposing it.
- W3-09 tests: header tests against a live host, XSS, CSRF and session tests, browser matrix and KDF benchmarks, signed provenance (the manifest and headers are built, see Deployment).
- Brand tokens: `styles.css` holds fallbacks; `brand:sync` output is not imported yet.

## Front door and sign-up (`src/onboarding/`)

A browser with no vault opens on `Welcome` (what Ward is, "Create your vault", "I already have a vault"), not on a bare
list of flows. Creating shows where the person is in sign-up (`Steps`); an existing vault is brought here by pairing or
recovery, as before. An empty vault shows `FirstRun` above the list, and the `Apps` page says where to get each app.

Everything in this folder is presentation and wording. Three screens wait on logic that belongs in `@rightkit/vault-web`
and are switched by flags in `src/onboarding/config.ts`, all `false` today, so nobody is shown a step this build cannot
carry out:

| Flag | Screen | Needs from `@rightkit/vault-web` |
| --- | --- | --- |
| `CLOUDFLARE_SETUP_WIRED` | `ConnectCloudflare` | A `CloudflareSetup` (shape in `src/onboarding/cloudflare.ts`): Cloudflare OAuth with PKCE, the token fallback, creating the D1 database, R2 bucket and sync Worker, and a sync origin chosen at run time instead of the build-time `VITE_SYNC_ORIGIN`. |
| `SETUP_CODE_SIGN_IN_WIRED` | Sign-in with the Emergency Kit's setup code | A sign-in flow that takes the sign-in address, Secret Key and master password on a new browser. |
| `WEB_IMPORT_WIRED` | `ImportPage` | Reading an export file in the vault worker and saving it as one removable batch. |

`ConnectCloudflare` and `ImportPage` are complete screens; when a flag turns on, the app passes the package's object in
and routes to the screen. Store links (`LINKS.appStore`, `LINKS.chromeExtension`) are empty until each listing exists;
an empty link shows "Not available yet".

This has been type-checked and looked at in a browser in light, dark and phone widths. It has not been through Gate,
`TestWeb` or a wasm build.
