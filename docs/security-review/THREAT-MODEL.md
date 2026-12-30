# Ward Threat Model

**Status (28 December 2026):** Updated to Ward (`Orthic-Labs/ward` `main @ 9a72746`, Apache-2.0) and RightKit (`main @ 24877c619a`), aligned with `docs/WARD-FINAL-SHAPE.md` §3–§4 and pinned RightKit components (`rightkit-password-vault 0.3.7`, `rightkit-vault-engine 0.5.1`, `rightkit-vault-sync 0.2.0`, `rightkit-vault-provider 0.1.3`, `rightkit-vault-provider-ffi 0.3.1`, `rightkit-vault-wasm 0.3.2`, `rightkit-vault-workload 0.1.2`, `rightkit-passkeys 0.2.6`, `rightkit-vault-native-host 0.2.0`, `@rightkit/vault-web 0.5.1`, `@rightkit/vault-extension-core 0.3.2`, `RightKitSwift 0.16.0`, and the portable Rust sync server `rightkit-vault-sync-server` / Cloudflare Workers Rust WASM host `rightkit-vault-sync-worker`). No independent review has occurred yet; a reviewer should verify every citation and stated boundary against pinned source.

---

**Note, 29 December.** Citations below (file and line) name the versions at `9a72746`. The versions Ward pins now are listed in [WHAT-SHIPS.md](WHAT-SHIPS.md); the cited lines were not all re-read at them.

## 1. Protected Assets

| Asset | Custody & Representation | Source Citation |
|---|---|---|
| **Vault secrets** (passwords, notes, cards, TOTP/HOTP seeds, passkey private keys, custom fields) | Sealed per-revision envelopes (`RevAad`) in native SQLite record store (`vault_revisions`, now the sole default storage backend; `WARD_DEV_NATIVE_RECORD_STORE` removed) or portable `rightkit-password-vault/2` backup/interchange file | `rightkit-password-vault 0.3.7` `vault.rs:2135-2295`, `vault/record_store.rs:35-56` |
| **Secret Key (`RK1-`)** | 256-bit device half of unlock; kept in OS credential store (`OsKeyStore`) and owner's Emergency Kit; **never** stored in the vault file or sync server | `keys.rs:115-199`, `engine.rs:107-140` |
| **Account Root Key & Collection Keys** | Wrapped in vault header (`root_key`, `collections[]`); unwrapped in `Zeroizing` memory only while unlocked | `vault.rs:551-586, 1043` |
| **Device-Local Encrypted Chooser Index** | Origin-to-item-ID projection encrypted with an independent 32-byte SQLCipher key stored in the local OS keystore; never synced and never a second authority | `vault/chooser_index.rs:1-36` |
| **Attachments (up to 50 MiB each, max 20/item)** | Sealed STREAM BE32 blobs on local disk / R2; 32-byte key and 19-byte prefix live inside item secret field `attachment.<id>` (non-revealable) | `attachment.rs:32-58, 240-334`; `revealable.rs:10-19` |
| **OS Device-Unlock Blob** | Account Root Key sealed by Secure Enclave (macOS/iOS) or Windows Hello key credential in `<vault>.device` / iOS App Group Keychain | `device.rs:34-52, 159-168`; `RightKitSwift 0.16.0` |
| **Portable Backups & Sealed Exports** | `.rkbackup` + `-files/` (sealed with vault keys); `rightkit-vault-export/1` (Argon2id + XChaCha20-Poly1305, ≥12-char passphrase) | `rightkit-vault-sync 0.2.0` `driver/backup.rs:12-17`; `rightkit-vault-import 0.2.1` `export.rs:27-33` |
| **Passkey Private Keys** | P-256 scalar (`Zeroizing`) in `passkey_record` (non-revealable); signed inside `rightkit-passkeys` only after origin/RP validation | `rightkit-passkeys 0.2.6` `credential.rs`; `revealable.rs:6, 15` |
| **Unattended Workload Shares** *(parked for v1)* | Sealed to the workload machine's independent X25519 key inside an issuer-signed credential (max 90 days) | `rightkit-vault-workload 0.1.2` `seal.rs:1-28`, `credential.rs:32-48` |

---

## 2. Core Security Requirements & Threat Boundaries (`WARD-FINAL-SHAPE.md` §3)

Ward's architecture is governed by four mandatory threat-boundary outcomes from `docs/WARD-FINAL-SHAPE.md` §3:

| Situation | Required Outcome & Implemented Controls | Honest Residual Risk / Limits |
|---|---|---|
| **1. Attacker obtains sync database (D1), encrypted attachments (R2), and routine service backups — without an unlocked endpoint or owner recovery material** | Zero passwords, passkey private keys, TOTP seeds, collection names, sensitive item metadata, or owner decryption keys are recoverable from those artifacts alone. Account/recovery reset paths hold only Ed25519 verifiers (`v2_recovery.verifier`) and cannot decrypt the vault (`recovery.rs`, `recovery_device.rs`). | Server/backup holder **does** observe protocol metadata enumerated in `CRYPTO-REVIEW-PACK.md` §3.5: account/device IDs, roster history, op counts/timestamps, ciphertext lengths (`size_bytes`, pending padding Decision 4), and R2 attachment sizes/counts. |
| **2. Sync service tampers with data, skips changes, or serves an old view** | Clients validate Ed25519 signatures and roster membership on every wrap and roster entry (`keydist.rs`), check gap-free hash-chained log links (`v2_log`), and pin signed checkpoints (`checkpoint.rs`), refusing rollback or fork (`Rollback`/`Fork`). Both the native server (`DalekVerifier`) and Cloudflare Workers WASM host (`WebCryptoEd25519Verifier`) run pure-Rust `check_strict_ed25519_inputs` before verification and fail closed (`503 ed25519_unavailable`) if WebCrypto Ed25519 is unavailable (`rightkit-vault-sync-worker` `src/webcrypto.rs`). | An isolated fresh device joining without an out-of-band trusted checkpoint anchor cannot detect a coherent server-wide stale snapshot. A hostile service can always withhold availability (DoS). |
| **3. Device locked, stolen, or compromised while unlocked; agent shares a shell** | Locked devices require OS-protected key release (Touch ID / Secure Enclave / Face ID / Windows Hello) or password + Secret Key; biometric-set changes invalidate `<vault>.device` (`device.rs:72-75`). Locking cancels privileged work and discards unlocked keys; WebView is destroyed on window close. Raw agent credential reads are refused (`ward-cli` exposes 4 non-disclosing verbs only; `revealable.rs` blocks seeds/passkeys/attachments). | **An already compromised unlocked endpoint is not contained merely by E2EE, CLI filtering, or a local socket label.** Same-user malware or an administrator on an unlocked host can read process memory or intercept UI input. Windows Hello is explicitly disclosed as `LESS_PROTECTED` (`device.rs:52`). |
| **4. Update service, dependency, signing credential, web delivery, or store package compromised** | Signed desktop releases and updater manifests (macOS `6KLGD3LLKF`, Windows `"Damned Ventures LLC"`), reproducible-build verification, SBOM/lockfile provenance (`DEPENDENCY-LICENCES.md`), and the compromised-signing-key revocation runbook (`README.md` §5). | Release signing keys cannot decrypt existing vaults on their own, **but** an installed compromised native binary or a malicious hosted web bundle can capture secrets immediately after unlock. Signed native apps remain the highest-trust path (§6). |

---

**Limits that apply to every row below (30 December).** These describe branch source, not a release.

* The signed-parent check in the desktop engine (S14) raises the bar but is not a security boundary against a same-user program, and Linux has no check. What protects items is the unlock and its Touch ID or Windows Hello prompt. S14 stays open.
* Agents running as the same OS user are not isolated from each other; one can use another's grants. A separate OS user is the real separation and is not built (P6.1 stays open).
* Ward does not print or return a value unless the owner allows output. A pinned command receives the secret in its environment, so an agent with a shell as the same user can read it.
* Nothing stored by Orthic's service opens a vault. A compromised live service could serve altered web code or misuse a permission during setup.

## 3. Four Principal Identities (`WARD-FINAL-SHAPE.md` §4)

Ward enforces strict separation across four distinct principal classes:

| Identity | Trust Boundary & Allowed Surface | Explicit Denials & Honest Limits |
|---|---|---|
| **1. Human Owner** | Signed native desktop app (`ward` over supervised stdio pipe to `ward-engine`), native mobile app (`Ward-iOS`), or explicitly unlocked web client. Full vault management, intentional UI reveal (excluding non-revealable seeds/passkeys/attachment keys), backup/restore, recovery, and device roster administration. | Desktop WebView assets are bundled locally with zero remote content; WebView is destroyed on window close. Release peer policy (`crates/engine/src/owner.rs`) admits only `6KLGD3LLKF` (macOS) and `"Damned Ventures LLC"` (Windows); unsigned local builds are refused by the broker. |
| **2. Scoped Local Agent** | `ward-cli` (`crates/cli/src/main.rs`) exposes **only** four non-disclosing verbs: `status`, `lock`, `generate`, `completions`. `ward-mcp` (parked for v1) exposes only the nine typed `vault.agent.*` methods returning redacted receipts; pending requests expire in 600 s. | Zero vault search, zero plaintext/TOTP/cookie export, zero `rp run` shell/env/template injection, zero arbitrary HTTP. **Honest limit:** A CLI signature, PID ancestry, TTY, or prompt is defense in depth, *not* a complete OS boundary against malicious same-user code. |
| **3. Scoped Remote Agent** *(parked for v1)* | Typed connector execution bound to principal, account, target, operation, scope/revision, expiry, and owner approval. Credentials are injected inside the broker through fixed connector schemas and never returned to the agent. | No arbitrary URLs, no general vault bearer tokens, no raw secret output in agent context, and no automatic retry assuming success after an unknown external effect (must reconcile before retrying). |
| **4. Separately Enrolled Unattended Workload** *(parked for v1)* | `ward-workload-broker` (`rightkit-vault-workload 0.1.2`) generates its own machine-local Ed25519/X25519 keys (`broker/enroll.rs`), receives only explicitly shared credentials sealed to its key inside a signed credential (max 90 days), and checks monotonic revocation lists (1 h default / 24 h max offline grace, 300 s max clock skew). | Never a personal roster device; holds no owner Account Root Key. **Honest limit:** The workload machine's OS user holds the workload's own seed and can access shares valid until expiry/revocation. Offline revocation cannot reach a disconnected broker past its grace window. |

---

## 4. User-Owned Cloudflare Sync Boundaries

* **Zero Orthic-hosted user vaults:** Per Owner Decision 7 (27 December 2026), Orthic Labs hosts **no** user vaults, sync databases, or encrypted attachment buckets. Orthic hosts only signed desktop installers and update manifests (`r2-rightapps` / `api.orthiclabs.com`).
* **User-owned deployment (`rightkit-vault-sync-server` & `rightkit-vault-sync-worker`, RightKit `main @ 24877c619a`):** Each user who enables optional sync deploys the Cloudflare Workers Rust WASM host (`rightkit-vault-sync-worker`, `worker 0.10.0`, D1 `DB_0` + R2 `BLOBS`, migrations `0001..0005.sql` in `crates/rightkit-vault-sync-worker/migrations/`) into their own Cloudflare account — or runs the native `selfhost` HTTP binary built from the same portable Rust sync server (`rightkit-vault-sync-server`: `MemorySyncStore`, `SqliteSyncStore`, native `selfhost` HTTP binary) over the identical `rightkit-sync-v2/1` wire contract.
* **Origin & authentication isolation:**
  * Separate origins for the sync API (`api.*`) and optional web vault (`vault.*`).
  * Strict bearer-token authentication (no cookies), exact single-origin CORS allowlisting (`WEB_ORIGINS`, never reflecting arbitrary `Origin`), explicit `RECOVERY_APP` fail-closed enforcement (`403 app_not_allowed`), and per-account / per-address rate-limiting and recovery lockout (`rate_limits`, `v2_throttle`).
  * Strict Ed25519 verification is enforced on every write: both native `DalekVerifier` and Cloudflare `WebCryptoEd25519Verifier` run pure-Rust `check_strict_ed25519_inputs` before curve verification (rejecting non-canonical `y >= p`, off-curve/small-order points, and `S >= L`), and the Workers host fails closed (`503 ed25519_unavailable`) if WebCrypto Ed25519 is unavailable.
  * First-owner enrollment (`POST /v2/owner/claim` -> `v2_deployment_owner` in `0005_single_owner_claim.sql`) permanently binds a fresh single-owner deployment so an unauthenticated third party who discovers the Worker URL cannot claim it.
* **Compromised Cloudflare account boundary:** An attacker who compromises the user's Cloudflare account gains the D1 database, R2 ciphertext blobs, and edge request logs (IPs, timing, sizes) and can deny service or serve stale views to unanchored fresh devices, **but cannot decrypt vault secrets, forge valid device roster entries, or issue valid collection key wraps** without an enrolled device's Ed25519 key or the owner's password + Secret Key.

---

## 5. Explicit-Fill-Only MV3 Browser Extension Boundary (Chrome & Edge v1)

Ward's v1 browser integration (`extension/`, `@rightkit/vault-extension-core 0.3.2`, `rightkit-vault-native-host 0.2.0`) is strictly scoped to **explicit user-gesture fill only** in Chrome and Chromium Edge:

* **What the extension keeps:** one ECDSA P-256 signing key the browser will not export, made at its first start, a request counter, and, while it is unlocked, a session name that dies with the browser. No vault data, no vault key and no password (`rightkit-vault-extension-wasm`, `rightkit-vault-native-host 0.3.1`).
* **Least-privilege MV3 surface (`extension/manifest.json`):**
  * `incognito: "not_allowed"` (private windows unsupported in v1).
  * `permissions`: `nativeMessaging`, `activeTab`, `webNavigation`, `scripting`, `storage`, `alarms` (the last two for the extension's own lock). No `<all_urls>` host permissions, no remote scripts, strict extension CSP (`default-src 'none'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`).
  * `capture: false` for v1: zero page-load content-script injection, zero passive prompts, zero inline page-drawn credential picker, zero post-fill save UI, and zero auto-submit.
* **Delivery & refusal guarantees:**
  * Fill runs **only** when the user explicitly clicks a candidate in the trusted browser popup.
  * Exact approved HTTPS origin and top-document/frame identity are checked before requesting fill and re-validated at delivery; redirects, cross-origin navigations, same-origin reloads after popup open, iframe mismatches, locked vault, revoked scope, missing native host, and active agent-session lockdown (`lockdown` fails closed) all refuse fill.
* **Honest residual limits:**
  * **Destination website trust:** Once the user clicks fill, the destination HTTPS site legitimately receives its own password; Ward prevents wrong-origin or silent page-load leakage, not a compromised destination website.
  * **Which program may ask (corrected 31 December):** The boundary is the pairing the owner approves by comparing six digits (plan step P0.3, contract C7): every request but `hello` and `pair` must be signed by a paired extension's key, and a fill spends a token made by one click. The helper also refuses a parent process that is no browser. A program running as the same OS user that drives the paired browser itself, or takes the browser's own profile, is not stopped by this.
  * **Separate locks:** The extension and the app window lock on their own. An open extension fills while the window is locked; a code or a card then needs the owner's "Allow" in the window. With "Keep unlocked" on, a copy of the browser profile on the same computer could go on with that session.
  * **Agent-session lockdown:** Fail-closed for observed brokered sessions, but cannot detect or govern every arbitrary browser-automation tool running as the same OS user.
  * **Firefox:** Unsupported for v1.

---

## 6. Honest Web-Client Supply-Chain Disclosure

Ward's optional web client (`web/`, `@rightkit/vault-web 0.6.2`, `rightkit-vault-wasm 0.4.0`; the live site still serves 0.5.1 and 0.3.2) separates a **no-key account/device plane** (managing authorized sessions, revocation, and sealed backup retrieval without entering password or Secret Key) from an **opt-in local WASM vault plane** that decrypts only on explicit local unlock.

* **Hardening implemented (`web/vite.config.ts`):**
  * `connect-src` is fixed at build time by `strictStaticPolicy`. On this branch it is `'self'`, the optional `VITE_SYNC_ORIGIN` **and every `https://*.workers.dev` address**, so injected script would have a way out (audit finding S10). The live build allows `'self'` only.
  * Zero third-party scripts, zero inline assets (`assetsInlineLimit: 0`), SRI SHA-384 attributes on script/stylesheet tags, `_headers` security policy, and deterministic `build-manifest.json` with SHA-256 digests of every shipped file.
  * Hosted by Orthic at `https://ward.orthiclabs.com`, not on an origin the user owns. The sync API is on the user's Worker, a different origin.
* **Honest supply-chain limitation (must stay visible to users):**
  * Every browser-delivered web application re-downloads executable code from its hosting origin/CDN on load. **If the web hosting origin, DNS, TLS certificate, or CDN is compromised and serves a modified HTML/JS/WASM bundle, that bundle runs inside the browser tab and can read secrets immediately after the user unlocks the vault.**
  * Neither a same-origin JavaScript verifier nor a cosmetic UI badge can defend against a hostile host serving the verifier itself.
  * Until an independent signed native app or installed extension verifies and enforces the web bundle's integrity *before* executing unlock-capable code, **Ward recommends signed native desktop and mobile clients as the highest-trust path** and discloses the web client's higher supply-chain exposure plainly.

---

## 7. Additional Adversary Matrix

| Adversary / Scenario | Primary Controls (with Source) | What It Does NOT Stop |
|---|---|---|
| **Lost or stolen locked device / disk** | Vault contains only XChaCha20-Poly1305 envelopes; unlock requires password + Secret Key (`keys.rs:371-400`). Secret Key is absent from the vault file. Chooser index uses an independent OS-keystore SQLCipher key (`vault/chooser_index.rs:20-36`). | Weak password if the Emergency Kit (`RK1-`) was also stolen. Unauthenticated `kdf` header downgrade risk until addressed in review (`CRYPTO-REVIEW-PACK.md` §6.1). |
| **Biometric tamper on device** | macOS/iOS Secure Enclave keys bind to the current biometric set; adding/changing biometrics invalidates `<vault>.device` (`device.rs:72-75`). Password + Secret Key remain the fallback. | Owner enrolling a biometric belonging to another person. |
| **Revoked device** | Roster `Revoke` sets `RotationDemand` across all collections (`keydist.rs:9-18`); new writes are blocked until collection epochs rotate and re-wrap only to active devices. | Plaintext or old epoch keys the revoked device already copied prior to revocation — affected service passwords must still be rotated at their services. |
| **Hostile / spoofed app or page requesting AutoFill or passkey** | `rightkit-vault-provider 0.1.3` (`caller.rs:15-25`) requires exact origin/aliases; accepts `client_data_hash` *only* with a platform-verified `privileged_origin` (and vice versa); verifies single-signer `assetlinks.json` for apps; `rightkit-passkeys` re-checks origin and RP ID before signing. `WardAutoFill-iOS` stays strictly read-only. | Compromise of the OS platform's own caller package/certificate attestation. |
| **Reveal of non-displayable cryptographic secrets** | Unified `revealable::is_revealable` (`rightkit-password-vault 0.3.7` `revealable.rs:10-19`) enforced in both native engine (`engine.rs:697`) and WASM: `totp_seed`, `totp`, `hotp_seed`, `passkey_record`, and `attachment.*` always return `not_revealable`. | Full plaintext export explicitly initiated by the owner (`rightkit-vault-import` requires explicit acknowledgement for plaintext CSV). |
| **Stale backup replay** | `vault.backup.restore` refuses any non-empty slot (`vault_exists`, `driver/recovery.rs:882-903`) and leaves sync disabled while renaming prior sync state so stale items cannot overwrite or delete newer synced records. | Data loss of edits made after the backup if the owner has no synced peer or newer backup. |
| **Breach-check service operator** | Opt-in only (`DisabledBreachChecker` keeps network off by default); only the first 5 hex characters of password SHA-1 leave the device (`rightkit-vault-health 0.2.0` `breach.rs:1-27`). | Observer learns that a check ran and sees the 5-hex-char prefix bucket. |
| **Out of scope** | Hardware/firmware/OS kernel/keychain compromise; same-user malware on an unlocked host; timing/power side channels beyond constant-time key comparison (`keys.rs:286-293`); legal compulsion; user self-disclosure; Linux desktop (unsupported for v1). | — |

---

## 8. Open Pre-Launch Tracking Items

1. **Outside cryptography specialist review & format freeze:** Required before any public release (`CRYPTO-REVIEW-PACK.md` §5 four mandatory decisions + §4 KAT vectors).
2. **Physical hardware & signed-peer qualification:** Signed macOS/Windows installers + updater rollback test, physical iPhone `Ward` + `WardAutoFill-iOS` memory/biometric/passkey proof, signed-dev Chrome & Edge explicit-fill refusal matrix, and real user-owned Cloudflare deployment witness.
3. **Storage default activation (closed at `9a72746`):** Native SQLite per-revision record store + encrypted chooser index is now the sole default storage backend (`rightkit-vault-engine 0.5.1` `assembly`; `WARD_DEV_NATIVE_RECORD_STORE` removed).
4. **Windows 11 passkey provider (`crates/win-passkey`):** Compiles against `rightkit-passkeys 0.2.6`, awaiting Windows 11 24H2+ (`>= 10.0.26100.6725`) MSIX packaging decision and live registration/assertion proof.
5. **Advisory exception renewal:** `.rightkit/advisory-exceptions.json` (`RUSTSEC-2024-0429` on Linux-only `glib 0.18.5`) requires owner review/renewal (past `2026-12-04`; see `DEPENDENCY-LICENCES.md` §5).
