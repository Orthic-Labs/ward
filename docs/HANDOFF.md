# Ward: parallel lanes handoff

Updated 2026-12-28 (19:20 IST). Written solely by Lane H (coordinator). Pre-dispatch 27 Dec baseline preserved in [docs/qualification/2026-12-27/README.md](qualification/2026-12-27/README.md). Linux desktop is **unsupported for v1** (`.rightgit.json` and `.github/workflows/ci.yml` untouched).

---

## Lane A — Cloudflare sync service (Rust — merged in RightKit `main @ 24877c619a`)
- **Works now:** Single portable Rust sync server (`rightkit-vault-sync-server`, 94 Rust tests across `MemorySyncStore`, `SqliteSyncStore`, and native `selfhost` HTTP binary) + Cloudflare Workers `worker 0.10.0` host (`rightkit-vault-sync-worker`, D1 `DB_0` + R2 `BLOBS` + WebCrypto Ed25519/WebAuthn) merged across Slices 1–4c + 4b (`bogusyogi/rightkit#3562`, `#3563`, `#3565`, `#3567`, `#3568`, `#3571`, `#3573`; Mac 9/9 PASS, Dell PASS). Legacy TypeScript `packages/sync-worker` deleted; D1 migrations (`0001..0005.sql`), `wrangler.single-owner.toml`, and Cloudflare deploy/backup/restore scripts (`cf-deploy.mjs` + `backup.mjs`, 14/14 Node tests) moved into `crates/rightkit-vault-sync-worker/`.
- **Live Cloudflare scratch deploy, two-device sync & CPU proof (28 Dec 2026, `ward-rust-proof-1798465575`, torn down and verified 404):**
  - **Bundle size (`pass`):** Cloudflare upload reported **`1,823.65 KiB` raw / `528.19 KiB` gzip** (**17.2%** of Cloudflare Free Plan's `3,072 KiB` / `3 MiB` cap); **`Worker Startup Time: 2 ms`**.
  - **Two-device end-to-end sync (`pass` — 26/26 requests `success`, `0` errors):** Applied all 5 remote D1 migrations (`0001..0005.sql`), verified `GET /v2/sync/health` + `GET /v1/sync/health`, Device A `POST /v2/owner/claim` + intruder `409`, Device A & Device B WebCrypto Ed25519 challenge/session, Device A enrolling Device B via signed `POST /v2/sync/roster` pairing proof + countersignature, 8 bidirectional v2 log pushes/pulls across Device A and Device B, 512 KiB streaming R2 upload (Device A) -> download + SHA-256 verify (Device B), and v1 96 KiB R2-spilled save (Device A) -> changes fetch (Device B).
  - **Measured Cloudflare CPU quantiles (`workersInvocationsAdaptive`, all 26 requests):** `p25 = 4.00 ms`, `p50 = 6.60 ms`, **`p75 = 11.73 ms`**, **`p90 = 19.32 ms`**, **`p99 = 47.92 ms`** (wall time `p50 = 529 ms`, `p99 = 1,850 ms`).
  - **Teardown (`pass`):** Scratch Worker, D1 database, and R2 bucket (2 objects emptied) deleted and verified `HTTP 404` on Cloudflare API; zero Ward Cloudflare resources exist.
- **Open risk / follow-up:** Size (`528.19 KiB` gzip) and startup (`2 ms`) fit Cloudflare Free Plan with wide headroom, and all 26 live requests succeeded with 0 errors, **but measured CPU (`p75 = 11.73 ms`, `p90 = 19.32 ms`, `p99 = 47.92 ms`) exceeds Cloudflare's published `10 ms` Free-Plan per-request CPU limit** (the API token did not expose billing/plan tier via `/subscriptions`, so whether `adrdsouza` is Free with burst tolerance or Workers Paid is unconfirmed). Profile and optimize CPU hot paths in RightKit's `rightkit-vault-sync-worker` (e.g. `check_strict_ed25519_inputs`, D1/JS serde marshalling, `wasm-opt`, and 512 KiB SHA-256) before claiming strict 10 ms Free-Plan headroom.
- **App-side files:** `deploy/cloudflare/ward-cloudflare.json` (naming/config constants only), `deploy/cloudflare/README.md` (updated for `crates/rightkit-vault-sync-worker`).

## Lane B — Mac hub
- **Works now:** 0 Rule-2.1 violations across `src/` and `src-tauri/src/`. Adopted published `rightkit-vault-engine 0.5.1` + `rightkit-vault-sync 0.2.0` on `lane/h-wave2`; Mac Gate passed `ward`, `ward-apple-ffi` (all 3 Apple targets), `ward-engine`, `ward-workload-broker`, `ward-dev`, and `qa-go`.
- **All 6 headless Mac journeys PASS (28 Dec 2026, `lane/h-wave2 @ 05a3bc3`):**
  - **`J-001` PASS** (`0.96 s`), **`J-006` PASS** (`0.94 s`), **`J-008` PASS** (`2.04 s` — sealed backup drill, wrong-cred refusal, attachment restore), **`J-009` PASS** (`1.63 s` — native SQLite backup & restore), **`J-012` PASS** (`1.02 s` — full daily use + `vault.lock`), **`J-013` PASS** (`0.70 s` — 5-manager removable batch import).
  - **Root cause of prior `J-008`/`J-009`/`J-012` failure proven:** Not a Ward engine or SQLite bug. Both unsigned and `6KLGD3LLKF`-signed `ward-dev` failed against a stale synthetic QA Keychain entry (`com.orthiclabs.ward-dev.vault` / `secret-key`, created `2026-12-27T10:58:40Z`) whose macOS Keychain ACL was pinned to an earlier `ward-dev` binary cdhash. Deleting that single stale synthetic QA item resolved all 3 journeys immediately.
- **Blocked:** GUI journeys (`J-002`..`J-005`, `J-007`, `J-014`, `J-015`, `P46`) await an interactive Mac GUI session.
- **App-side files:** `qa-e2e/go/sync_journeys_test.go`, `qa-e2e/go/daily_journeys_test.go`.

## Lane C — Windows hub
- **Works now:** `rightkit-passkeys 0.2.6` published and adopted in `crates/win-passkey/Cargo.toml` alongside `rightkit-vault-engine 0.5.1`; `W-001`..`W-004` (`qa-e2e/go/windows_journeys_test.go`) compile on Mac Gate.
- **Blocked:** Dell Gate build + headless/GUI Windows runs (`W-001`..`W-004`, `J-001`, `J-006`, `J-008`, `J-009`) **not run**; coordinate Dell build slot with `theo` and Windows signing cert (Lane G) for MSIX passkey registration.
- **App-side files:** `qa-e2e/go/windows_journeys_test.go`.

## Lane D — Web vault
- **Works now:** `@rightkit/vault-web 0.5.1` and `rightkit-vault-wasm 0.3.2` published and adopted on `main` (Trusted Types `rightkit-worker` policy, PRF unlock, cross-tab `RevokedGate`, `web/scripts/{local-https,verify-live}.mjs`).
- **Live browser verification PASS (28 Dec 2026, `web.yml` run `52311868357`):**
  - First real browser run caught a P0 CSP bug (`connect-src 'none'` blocked `vault.worker.ts` from fetching its own same-origin `rp_wasm_bg-*.wasm`). Fixed `web/vite.config.ts` (`connect: ["'self'", syncOrigin]`) and `qa-e2e/go/checks/web_test.go` (also copied `web/scripts` for `TestWeb`), passed cloud `web.yml` + `TestWeb`, and verified live in Chromium under full `_headers` CSP + Trusted Types + COOP/COEP: real WASM vault creation (`Save your Emergency Kit` + `RK1-...` Secret Key), unlocked vault UI, `Lock`, and re-unlock all passed with **0** console, CSP, or Trusted Types errors.
- **Blocked:** Public Pages hosting awaits deployment decision (not blocking local verification).
- **App-side files:** `web/vite.config.ts`, `qa-e2e/go/checks/web_test.go`, `web/scripts/local-https.mjs`, `web/scripts/verify-live.mjs`.

## Lane E — iOS app and AutoFill (read-only extension)
- **Works now:** `RightKitSwift 0.16.0` (with sign-out fix) and `rightkit-vault-provider-ffi 0.3.1` (ABI 6) published and adopted on `main`; thin Ward SwiftUI views (`WardVaultAssembly.swift`, `WardRootView.swift`, `WardAutoFillStatusView.swift`) wired to `VaultPairingController` and `VaultRecoveryController` (replaced stale pre-ABI-6 placeholder text).
- **Correction (29 December, re-read 30 December):** iPhone sync is **not** wired. Nothing in `apple/Sources` creates or starts a `VaultSyncCoordinator`; `VaultSyncFFI` appears only in a comment. Pairing also drops the root key it receives (audit findings A1, A2). The branch now pins `RightKitSwift 0.17.0`; see `docs/security-review/WHAT-SHIPS.md`.
- **Xcode 27.3 Simulator + macOS extension build & live launch PASS (28 Dec 2026):**
  - `.gate.toml` `[workspace.ward-apple-ffi]` builds and stores `libward_apple_ffi.a` via Gate for `aarch64-apple-ios` (`19.5 s`), `aarch64-apple-ios-sim` (`19.7 s`), and `aarch64-apple-darwin` (`16.3 s`).
  - `apple/scripts/build-xcframework.sh` verified all 16 required `rkvp_*` symbols in all 3 slices, assembled `apple/Artifacts/WardFFI.xcframework`, and generated `apple/Ward.xcodeproj` via `xcodegen`.
  - `xcodebuild` passed for **`Ward-iOS`** (`Ward-iOS.app` + embedded & validated `WardAutoFill-iOS.appex` on `iPhone 18 Pro` Simulator) AND **`WardAutoFill-macOS`** (`BUILD SUCCEEDED`), and `TestTheAppleIdentifiersAgree` (`qa-checks`) passed.
  - Installed and launched `com.orthiclabs.ward` live on booted `iPhone 18 Pro` Simulator: verified live rendering of the `Ward` onboarding UI (`Pair with a Trusted Device`, `Sign In to Recover`, `Ward AutoFill` status) with `com.orthiclabs.ward.autofill(0.1.2)` registered via `pluginkit`.
- **Blocked:** Physical iPhone qualification awaits `6KLGD3LLKF` provisioning and connected iPhone.
- **App-side files:** `apple/Sources/WardAppleGlue/{WardVaultAssembly.swift,WardRootView.swift,WardAutoFillStatusView.swift}`, `apple/scripts/build-xcframework.sh`, `.gate.toml`.

## Lane F — Vault core and storage (RightKit)
- **Works now:** Merged and published (`rightkit-password-vault 0.3.7`, `rightkit-vault-engine 0.5.1`, `rightkit-vault-sync 0.2.0`, `rightkit-vault-provider 0.1.3`, `rightkit-vault-provider-ffi 0.3.1`, `rightkit-vault-workload 0.1.2`). Native SQLite is the sole default in Ward `lane/h-wave2`, `WARD_DEV_NATIVE_RECORD_STORE` opt-in removed, and verified end-to-end on Mac across all 6 headless journeys (`J-001`, `J-006`, `J-008`, `J-009`, `J-012`, `J-013`).
- **Blocked:** Dell Windows journey verification (Lane C).

## Lane G — Signing, packaging and updates (configuration only over `@rightkit/release`)
- **Works now:** Configuration-only over `@rightkit/release` (`right-release.config.json`, `packaging/windows/AppxManifest.passkey-provider.fragment.xml`); duplicate Ward packaging docs removed; Android ID confirmed (`com.orthiclabs.ward`). `Developer ID Application: Adrian D'souza (6KLGD3LLKF)` is unlocked in macOS Keychain and verified (`codesign --options runtime` succeeds without prompt).
- **Blocked:** Publishing/releases are frozen globally per Adrian's directive (28 Dec) until the Go release tool replaces and deletes the Node release package; local unsigned/signed dev builds and tests continue (coordinated with `theo`).

## Lane H — Integration (Coordinator)
- **Works now:** All RightKit Batch 1 + Rust sync server slices (`#3529`–`#3573`) merged; published crate pins adopted on Ward `lane/h-wave2`; Mac Gate PASS (`ward`, `ward-apple-ffi`, `ward-engine`, `ward-workload-broker`, `ward-dev`, `qa-go`); 6/6 Mac headless journeys PASS (`J-001`, `J-006`, `J-008`, `J-009`, `J-012`, `J-013`); `Ward-iOS` + `WardAutoFill-iOS` Simulator build PASS; Rust Worker packaged (`538,076 B` gzip) + local `workerd` D1+R2+WebCrypto PASS.
- **Blocked:** PR `#53` (`ward/land-vault-engineering`) and `lane/h-wave2` await Adrian's merge decision; live Cloudflare scratch deploy awaits Adrian's explicit go-ahead; Dell Windows runs (`W-001`..`W-004`) await Dell build slot.

## Lane I — Outside review packet (blocks public release & format freeze only)
- **Works now:** All 4 `docs/security-review/` files (`README.md`, `THREAT-MODEL.md`, `CRYPTO-REVIEW-PACK.md`, `DEPENDENCY-LICENCES.md`) updated on 28 Dec 2026 to Ward `main` + RightKit `main @ 24877c619a` pins, native SQLite default, and merged Rust `rightkit-vault-sync-server` / `rightkit-vault-sync-worker` (zero stale `@rightkit/sync-worker` or TypeScript/D1 references).
- **Blocked:** Specialist reviewer selection and `RUSTSEC-2024-0429` renewal before public release.

## Lane J — Browser fill in Chrome & Edge (explicit-fill only, follows Lane G)
- **Works now:** `extension/` (`becijghjkckiomdffkbplnnojembaceh`, `capture: false`) passes `tsc --noEmit`, `pnpm --dir extension run build`, `qa-e2e/extension/run.ts` (14/14 PASS), `qa-e2e/window/run.ts` (4/4 PASS), and cloud `extension.yml` (`52319567357` on `main`).
- **Live Chrome 159 verification PASS (28 Dec 2026):** Loaded built MV3 `extension/dist` into real Google Chrome (`Chrome/159.0.8154.113`) via CDP `Extensions.loadUnpacked`: confirmed exact extension ID `becijghjkckiomdffkbplnnojembaceh`, exact minimal permissions (`nativeMessaging`, `activeTab`, `webNavigation`, `scripting`; zero host permissions), clean `background.js` service worker + `popup.html` render (0 JS exceptions, fail-closed without native host), and zero passive autofill or leaked page globals on a live login form.
- **Blocked:** Full native-host end-to-end Chrome/Edge `J-016`/`J-017` journeys await signed Mac/Windows `ward-browser-host` + `ward-engine` builds after `theo` clears the Gate slot.
