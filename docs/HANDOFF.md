# Ward: parallel lanes handoff

Updated 2026-12-28 (16:00 IST). Written solely by Lane H (coordinator). Pre-dispatch 27 Dec baseline preserved in [docs/qualification/2026-12-27/README.md](qualification/2026-12-27/README.md). Linux desktop is **unsupported for v1** (`.rightgit.json` and `.github/workflows/ci.yml` untouched).

---

## Lane A — Cloudflare sync service (Rust — merged in RightKit `main @ 24877c619a`)
- **Works now:** Single portable Rust sync server (`rightkit-vault-sync-server`, 94 Rust tests across `MemorySyncStore`, `SqliteSyncStore`, and native `selfhost` HTTP binary) + Cloudflare Workers `worker 0.10.0` host (`rightkit-vault-sync-worker`, D1 `DB_0` + R2 `BLOBS` + WebCrypto Ed25519/WebAuthn) merged across Slices 1–4c + 4b (`bogusyogi/rightkit#3562`, `#3563`, `#3565`, `#3567`, `#3568`, `#3571`, `#3573`; Mac 9/9 PASS, Dell PASS). Legacy TypeScript `packages/sync-worker` deleted; D1 migrations (`0001..0005.sql`), `wrangler.single-owner.toml`, and Cloudflare deploy/backup/restore scripts (`cf-deploy.mjs` + `backup.mjs`, 14/14 Node tests) moved into `crates/rightkit-vault-sync-worker/`.
- **Measured bundle size (28 Dec 2026):** Packaged Gate-built `rightkit_vault_sync_worker.wasm` (`eed0f828...`, `wasm-bindgen 0.2.131`) via `package-worker.mjs`: **`1,863,886 B` raw (`1.78 MiB`) / `538,076 B` gzip (`0.51 MiB`)** — **17.1%** of Cloudflare Free Plan's `3,145,728 B` (`3 MiB`) compressed cap (`fitsCfFreePlan: true`).
- **Cloudflare live state:** Early synthetic TS oracle deployment (`ward-sync-test*` + `ward-vault-test`) was **deleted on 28 Dec 2026** per Adrian's instruction; zero Ward Cloudflare resources exist.
- **Open gap / blocked:**
  1. Live Free-Plan Cloudflare CPU + two-device v2/v1 sync run on the merged Rust Worker is **not run** pending Adrian's explicit approval to deploy a temporary scratch Worker/D1/R2 and tear it down.
  2. `rightkit-vault-sync-worker` compiles `wasm32-unknown-unknown` in Gate and tests its deploy scripts, but has **0 local `workerd`/Miniflare runtime tests** exercising `D1SyncStore`/`R2BlobStore` directly.
- **App-side files:** `deploy/cloudflare/ward-cloudflare.json` (naming/config constants only), `deploy/cloudflare/README.md` (updated for `crates/rightkit-vault-sync-worker`).

## Lane B — Mac hub
- **Works now:** 0 Rule-2.1 violations across `src/` and `src-tauri/src/`. Adopted published `rightkit-vault-engine 0.5.1` + `rightkit-vault-sync 0.2.0` on `lane/h-wave2`; Mac Gate passed `ward`, `ward-apple-ffi`, `ward-engine`, `ward-workload-broker` (4/4). Prior headless runs on `ward-dev`: **`J-001` pass**, **`J-006` pass**, **`J-013` pass**.
- **Blocked (merge blocker on `lane/h-wave2` / PR `#53`):** `J-008`, `J-009`, and `J-012` failed on an unsigned ad-hoc rebuild at `vault.status`/`vault.lock` (`key_store`); Keychain ACL cause is **unproven** until re-run on a `6KLGD3LLKF`-signed dev build. GUI journeys (`J-002`..`J-005`, `J-007`, `J-014`, `J-015`, `P46`) await an interactive Mac GUI session.
- **Next:** Coordinate Mac build slot with `theo`, produce `6KLGD3LLKF`-signed dev build, and re-run `J-008`, `J-009`, `J-012` (fix if real bug, or confirm resolved on signed build).
- **App-side files:** `qa-e2e/go/sync_journeys_test.go`, `qa-e2e/go/daily_journeys_test.go`.

## Lane C — Windows hub
- **Works now:** `rightkit-passkeys 0.2.6` published and adopted in `crates/win-passkey/Cargo.toml` alongside `rightkit-vault-engine 0.5.1`; `W-001`..`W-004` (`qa-e2e/go/windows_journeys_test.go`) compile on Mac Gate.
- **Blocked:** Dell Gate build + headless/GUI Windows runs (`W-001`..`W-004`, `J-001`, `J-006`, `J-008`, `J-009`) **not run**; coordinate Dell build slot with `theo` and Windows signing cert (Lane G) for MSIX passkey registration.
- **App-side files:** `qa-e2e/go/windows_journeys_test.go`.

## Lane D — Web vault
- **Works now:** `@rightkit/vault-web 0.5.1` and `rightkit-vault-wasm 0.3.2` published and adopted on `lane/h-wave2` (with Trusted Types `rightkit-worker` policy, PRF unlock, cross-tab `RevokedGate`, and `web/scripts/{local-https,verify-live}.mjs`).
- **Blocked:** Live browser verification (`TestWeb` + Chrome/Safari/Edge over `https://vault.ward.localhost:8443`) **not run**; hosting awaits Adrian's Cloudflare approval.
- **App-side files:** `web/scripts/local-https.mjs`, `web/scripts/verify-live.mjs`.

## Lane E — iOS app and AutoFill (read-only extension)
- **Works now:** `RightKitSwift 0.16.0` (with sign-out fix) and `rightkit-vault-provider-ffi 0.3.1` (ABI 6) published and adopted on `lane/h-wave2`; thin Ward SwiftUI views (`WardVaultAssembly.swift`, `WardRootView.swift`) and `apple/scripts/build-xcframework.sh` integrated; `ward-apple-ffi` passes Mac Gate.
- **Blocked:** Xcode Simulator build (`WardFFI.xcframework` + `Ward-iOS` + `WardAutoFill-iOS` on `Xcode 27.3` / `iPhone 18 Pro` Simulator) **not run** (ready to run after coordinating build slot with `theo`); physical iPhone qualification awaits `6KLGD3LLKF` provisioning and connected iPhone.
- **App-side files:** `apple/Sources/WardAppleGlue/{WardVaultAssembly.swift,WardRootView.swift}`, `apple/scripts/build-xcframework.sh`.

## Lane F — Vault core and storage (RightKit)
- **Works now:** Merged and published (`rightkit-password-vault 0.3.7`, `rightkit-vault-engine 0.5.1`, `rightkit-vault-sync 0.2.0`, `rightkit-vault-provider 0.1.3`, `rightkit-vault-provider-ffi 0.3.1`, `rightkit-vault-workload 0.1.2`). Native SQLite is the sole default in Ward `lane/h-wave2` and the `WARD_DEV_NATIVE_RECORD_STORE` opt-in has been removed.
- **Blocked:** Desktop journey re-verification on default SQLite store waits on signed Mac build (Lane B) and Dell run (Lane C).

## Lane G — Signing, packaging and updates (configuration only over `@rightkit/release`)
- **Works now:** Configuration-only over `@rightkit/release` (`right-release.config.json`, `packaging/windows/AppxManifest.passkey-provider.fragment.xml`); duplicate Ward packaging docs removed; Android ID confirmed (`com.orthiclabs.ward`). `Developer ID Application: Adrian D'souza (6KLGD3LLKF)` is present in macOS Keychain.
- **Blocked:** Publishing/releases are frozen globally per Adrian's directive (28 Dec) until the Go release tool replaces and deletes the Node release package; local unsigned/signed dev builds and tests continue (coordinated with `theo`).

## Lane H — Integration (Coordinator)
- **Works now:** All RightKit Batch 1 + Rust sync server slices (`#3529`–`#3573`) merged; published crate pins adopted on Ward `lane/h-wave2` (`4e235ba`, Mac Gate 4/4 PASS on `ward`, `ward-apple-ffi`, `ward-engine`, `ward-workload-broker`).
- **Blocked:** PR `#53` (`ward/land-vault-engineering`) still open (awaits Adrian's merge click); `lane/h-wave2` merge blocked until signed Mac `J-008`/`J-009`/`J-012` pass, Xcode Simulator/iPhone runs complete, and Dell Windows checks pass.

## Lane I — Outside review packet (blocks public release & format freeze only)
- **Works now:** All 4 `docs/security-review/` files updated for Ward (Apache-2.0, current lockfile SHA-256 digests refreshed on `lane/h-wave2`).
- **Blocked:** Update `docs/security-review/` carrier sections from retired TS `@rightkit/sync-worker` to merged Rust `rightkit-vault-sync-server`/`rightkit-vault-sync-worker`; specialist reviewer selection and `RUSTSEC-2024-0429` renewal before public release.

## Lane J — Browser fill in Chrome & Edge (explicit-fill only, follows Lane G)
- **Works now:** `extension/` (`becijghjkckiomdffkbplnnojembaceh`, `capture: false`) and `crates/browser-host/` pass static policy checks; `J-016`/`J-017` compile cleanly.
- **Blocked:** Live Chrome/Edge execution awaits locally signed Mac/Windows dev builds.
