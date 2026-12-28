# Ward: parallel lanes handoff

Updated 2026-12-27 (23:30 IST). Written solely by Lane H (coordinator). Pre-dispatch 27 Dec baseline preserved in [docs/qualification/2026-12-27/README.md](qualification/2026-12-27/README.md). Linux desktop is **unsupported for v1** (`.rightgit.json` and `.github/workflows/ci.yml` untouched).

---

## Lane A — Cloudflare sync service (Rust pivot — 27 Dec 2026)
- **Direction change (27 Dec 2026):** Adrian superseded the TS Worker v1 exception: build **one Rust sync server** (`rlib` core over async storage trait + two hosts: Cloudflare `worker` 0.10.0 D1/R2 + native single-binary self-host) starting from `crates/rightkit-vault-sync` (`native_authority`), keeping exact `rightkit-sync-v2/1` routes (`GET /v2/sync/health`, `POST /v2/sync/log/push`, `GET /v2/sync/log`, etc.). TS `packages/sync-worker` is frozen as the conformance oracle and retired in the same series once Rust achieves parity.
- **Live Cloudflare Free Plan baseline (TS oracle, 28 Dec 2026 — deleted):** Early synthetic test setup (Worker `ward-sync-test`, D1 `ward-sync-test-db`, R2 `ward-sync-test-blobs`, Pages `ward-vault-test`) verified claim, 2-device Ed25519 sync, R2 blob, revoke, upgrade, rollback, and backup/restore on Free Plan (`\$0/mo`, 0 CPU-limit errors; 4 Wrangler/D1 findings carried into Rust deploy tooling), and was **deleted on 28 Dec 2026** per Adrian's instruction. Zero Ward Cloudflare resources currently exist; no Cloudflare deployment happens without Adrian's separate approval.
- **Next:** Step 1 draft PR on `bogusyogi/rightkit` (`lane/a-rust-sync-server`): split `native_authority` storage behind an async `SyncStore` trait + minimal `worker 0.10.0` D1/R2 slice (`health`, `log/push`, `log` pull), build `wasm32` + native via RightKit Gate, and prove live push + pull + Free Plan gzip size (<3 MiB) and CPU (<10 ms) on real Cloudflare D1 before porting remaining routes.
- **App-side files added:** `deploy/cloudflare/ward-cloudflare.json` (Ward naming/config constants only), `deploy/cloudflare/README.md`.

## Lane B — Mac hub
- **Works now:** 0 Rule-2.1 violations across `src/` and `src-tauri/src/`; Mac Gate passed 6/6 touched workspaces (`qa-checks`, `qa-go`, `ward`, `ward-browser-host`, `ward-dev`, `ward-win-passkey`) + 21/21 preflight on `lane/h-wave1`. Live headless Mac runs on Gate-stored `ward-dev`: **`J-001` pass**, **`J-006` pass** (uninstalled-host fix verified), **`J-013` pass** (5-manager removable batch import, 0 plaintext temp files); `J-012` passed all CRUD/generator/TOTP/history/attachments/trash/restore calls up to `vault.lock` (`key_store`).
- **Blocked (merge blocker on `lane/h-wave1`):** `J-008`, `J-009`, and `J-012` fail at `vault.status`/`vault.lock` with `key_store` (Keychain ACL on unsigned ad-hoc rebuild is plausible but **unproven** — do not merge `lane/h-wave1` to `main` until `J-008`, `J-009`, and `J-012` pass again on a signed dev build); GUI journeys (`J-002`..`J-005`, `J-007`, `J-014`, `J-015`, `P46`) need an interactive Mac GUI session with Accessibility/Screen Recording, `WARD_QA_RIGHT_CTL`, and locally `6KLGD3LLKF`-signed `ward-dev`.
- **Next:** Prove `J-008`, `J-009`, `J-012` and GUI journeys on a locally `6KLGD3LLKF`-signed dev build in a Mac GUI session.
- **RightKit changes waiting for publish:** None from Lane B (native SQLite default comes via Lane F `bogusyogi/rightkit#3529`).
- **App-side files added:** `qa-e2e/go/sync_journeys_test.go`, `qa-e2e/go/daily_journeys_test.go` (Go QA journey drivers only; zero app logic).

## Lane C — Windows hub
- **Works now:** `crates/win-passkey/src/` audited (0 Rule-2.1 hits), stale toolchain docs fixed, `MIN_WINDOWS_BUILD_TEXT = "10.0.26100.6725"` wired; `ward-win-passkey` and `W-001`..`W-004` (`qa-e2e/go/windows_journeys_test.go`) passed Mac Gate on `lane/h-wave1` (`50475a1`). RightKit `crates/rightkit-passkeys` 4-item hardening PR opened (`bogusyogi/rightkit#3536`, updated to `2ec47298de` with `-PluginActivated -Embedding` COM activation fix per `rightkit (Claude B)` review).
- **Blocked:** Dell Gate build & headless/GUI Windows journeys held while Dell build queue clears (2 builds ahead on Dell per `rightkit (Claude B)`), plus Dell GUI session and Windows signing cert (Lane G) for MSIX passkey registration.
- **Next:** Wait for `rightkit (Claude B)` to Gate-build/merge `#3536`, then run Dell Gate + headless `J-001`, `J-006`, `J-008`, `J-009`, `W-001`, `W-004` when Dell clears.
- **RightKit changes waiting for publish:** `rightkit-passkeys` (`bogusyogi/rightkit#3536`, `2ec47298de`, queued with `rightkit (Claude B)`).
- **App-side files added:** `qa-e2e/go/windows_journeys_test.go` (Go QA journey driver only).

## Lane D — Web vault
- **Works now:** WebAuthn PRF `unlock_prf` wired end-to-end across `rightkit-vault-wasm` and `@rightkit/vault-web` (**166/166** tests + `tsc` pass on macOS, `bogusyogi/rightkit#3531`, `6728779e3`), `AUTO_LOCK_MS` moved to RightKit, cross-tab `RevokedGate.recheck()` and recovered-browser `prf_begin` fixed; thin Ward assembly (`web/src/`, `web/scripts/{local-https,verify-live}.mjs`, 2/2 known `indexedDB` grep hits) ready on Ward `lane/d-web-vault` (`a2cd89d`).
- **Blocked:** Ward merge/build waits on `@rightkit/vault-web` publish (`#3531`) + `wasm-bindgen-cli = 0.2.130` + `mkcert`; live Chrome/Safari/Edge runs await interactive browser session; hosting awaits Lane A Cloudflare credentials.
- **Next:** Adopt published `@rightkit/vault-web` pin, merge Ward `lane/d-web-vault`, build WASM + `TestWeb`, and run real Chrome/Safari/Edge verification over `https://vault.ward.localhost:8443` (verifying `connect-src` same-origin `.wasm` fetch).
- **RightKit changes waiting for publish:** `@rightkit/vault-web`, `rightkit-vault-wasm` (`bogusyogi/rightkit#3531`, queued with `rightkit (Claude B)`).
- **App-side files added (staged on `lane/d-web-vault`):** `web/scripts/local-https.mjs`, `web/scripts/verify-live.mjs` (local dev TLS/header verification scripts only; zero vault logic).

## Lane E — iOS app and AutoFill (read-only extension)
- **Works now:** Full `RightKitSwift` iOS vault/pairing/recovery/sync/TOTP/biometric (`.biometryCurrentSet` default + `ChooserKeySessionStore`) + read-only AutoFill (`RegistrationOnThisPath` host handoff) view models pass **79/79** `RightKitVaultProviderTests` + **37/37** `RightKitCredentialsTests` + `RightKitVaultProviderFFI` build on macOS (`bogusyogi/rightkit#3532`, `5fca05157`). Thin Ward SwiftUI views + `apple/scripts/build-xcframework.sh` pass `TestTheAppleIdentifiersAgree` with 0 Rule-2.1/Apple-hygiene hits on Ward `lane/e-ios` (`5e35d19ea`).
- **Blocked:** Ward merge/Xcode simulator build waits on `RightKitSwift` publish (`#3532`, plus `Orthic-Labs/rightkit` SwiftPM tag mirror) and Lane F synchronized C header (`RKVP_RECOVERY_REQUIRED = 13`); physical iPhone proof awaits Xcode team `6KLGD3LLKF` provisioning and connected iPhone.
- **Next:** Adopt published `RightKitSwift` tag, build `WardFFI.xcframework` via `apple/scripts/build-xcframework.sh`, compile `Ward-iOS` + `WardAutoFill-iOS` for Simulator, then qualify on physical iPhone.
- **RightKit changes waiting for publish:** `RightKitSwift` (`bogusyogi/rightkit#3532`, queued with `rightkit (Claude B)`).
- **App-side files added (staged on `lane/e-ios`):** `apple/Sources/WardAppleGlue/{WardVaultAssembly.swift,WardRootView.swift}` (thin SwiftUI binding assembly), `apple/scripts/build-xcframework.sh` (FFI packaging script).

## Lane F — Vault core and storage (RightKit)
- **Works now:** §2A storage gates (read-only fail-closed on hot DELETE rollback journal with `Status::RecoveryRequired = 13` / `"Open Ward to finish recovery"`, owner-only `Vault::open_owner`, pending-install rollback for interrupted join/restore), incremental per-item encrypted chooser index (`CHOOSER_INDEX_FORMAT_VERSION = 1`), native SQLite default in `rightkit-vault-engine` (`assembly::run_dev_record_store` removed), and cross-target native/WASM KAT modules (`rightkit-password-vault::kat`, `rightkit-vault-sync::kat`, independently cross-checked in Python/Node) committed in `bogusyogi/rightkit#3529` (`96f5e5379`).
- **Blocked:** Gate build/merge/publish queued with `rightkit (Claude B)`.
- **Next:** Once `#3529` publishes, remove `WARD_DEV_NATIVE_RECORD_STORE` opt-in from Ward `crates/engine` & `crates/dev`, re-run all desktop journeys on default SQLite store, and sync `RKVP_RECOVERY_REQUIRED = 13` header with Lane E.
- **RightKit changes waiting for publish:** `rightkit-password-vault`, `rightkit-vault-engine`, `rightkit-vault-sync`, `rightkit-vault-provider`, `rightkit-vault-provider-ffi` (`bogusyogi/rightkit#3529`, queued with `rightkit (Claude B)`).
- **App-side files added:** None.

## Lane G — Signing, packaging and updates (configuration only over `@rightkit/release`)
- **Works now:** `right-release.config.json` updated (`updaterKeyId = 29395F9FF466261D`, `extension/native-host-manifests/**` added to `buildInputs`, nested `6KLGD3LLKF` dev sidecar verification, versioned R2 rollback routes) and `packaging/windows/AppxManifest.passkey-provider.fragment.xml` aligned; duplicate Ward release/reproducible-build docs removed (RightKit `@rightkit/release` + `rightkit/docs/` own all suite release, signing, update, and Windows identity procedures). `@rightkit/release` config validation, `xmllint`, and extension key ID derivation (`becijghjkckiomdffkbplnnojembaceh`) pass. Android ID confirmed: `applicationId = "com.orthiclabs.ward"` / `namespace = "com.orthiclabs.ward.android"`.
- **Blocked:** Owner signing sessions (macOS Aqua `6KLGD3LLKF`, Windows Authenticode `Damned Ventures LLC`, minisign key, App Store Connect). Any missing Windows passkey identity feature goes into RightKit `@rightkit/release`, never Ward.
- **Next:** Produce locally signed Mac/Windows dev builds via `@rightkit/release` once Adrian's signing sessions are open to unblock Lanes B, C, and J.
- **RightKit changes waiting for publish:** None.
- **App-side files added:** None (configuration edits only in `right-release.config.json` and `packaging/windows/AppxManifest.passkey-provider.fragment.xml`).

## Lane H — Integration (Coordinator)
- **Works now:** Hour-1 hygiene done; `docs/WARD-FINAL-SHAPE.md` §7 + `.rightkit-local-build.json` updated; **5 RightKit PRs** (`#3529`, `#3530`, `#3531`, `#3532`, `#3536`) opened and handed to `rightkit (Claude B)` on Pulse; Wave-1 Ward lanes (`H-hour1`, `A`, `B`, `C`, `G`, `I`, `J` + `journeys.toml` `J-010`..`J-017`, `W-001`..`W-004`) integrated onto `lane/h-wave1` (`50475a1`), passing 21/21 Mac Gate preflight and 6/6 touched workspaces (`qa-checks`, `qa-go`, `ward`, `ward-browser-host`, `ward-dev`, `ward-win-passkey`) with 0 new Rule-2.1 grep hits.
- **Blocked:** Ward PR #53 (`3fa287c`) open on GitHub pending merge; Wave-2 Ward pin adoption (`lane/d-web-vault`, `lane/e-ios`, Lane F toggle removal) awaits `#3529`–`#3532` publishes from `rightkit (Claude B)`.
- **Next:** Adopt RightKit Batch-1 published pins into Ward Wave-2, merge Ward `lane/d-web-vault` + `lane/e-ios`, build `WardFFI.xcframework`, and clear remaining hardware/GUI journeys once handovers arrive.
- **RightKit changes waiting for publish:** Batch 1 (`#3529`, `#3530`, `#3531`, `#3532`) + `#3536` (`rightkit-passkeys` at `2ec47298de`).
- **App-side files added:** Updated `journeys.toml` and `docs/HANDOFF.md` only.

## Lane I — Outside review packet (blocks public release & format freeze only)
- **Works now:** All 4 `docs/security-review/` files (`README.md`, `CRYPTO-REVIEW-PACK.md`, `THREAT-MODEL.md`, `DEPENDENCY-LICENCES.md`) updated from `RightPass` to `Ward` (`3fa287c`, Apache-2.0, exact lockfile SHA-256 tallies, SQLite + chooser AAD tuples, all 4 mandatory pre-freeze yes/no decisions, and §4.2 KAT anchor table populated with Lane F `96f5e5379` `KAT-01`..`KAT-08` + `KAT-09`) on `lane/h-wave1`.
- **Blocked:** Specialist reviewer selection by Adrian; `RUSTSEC-2024-0429` (`reviewBy: 2026-12-04`) exception renewal before release.
- **Next:** Update KAT table SHAs to published RightKit versions after `#3529`/`#3531` merge and hand packet to Adrian's chosen reviewer.
- **RightKit changes waiting for publish:** None.
- **App-side files added:** None (updated existing `docs/security-review/*`).

## Lane J — Browser fill in Chrome & Edge (explicit-fill only, follows Lane G)
- **Works now:** `extension/` (`capture: false`, `becijghjkckiomdffkbplnnojembaceh`) and `crates/browser-host/` pass Rule-2.1 grep (0 hits) and `qa-e2e/extension/run.ts` (2/2 pass); fixed stale native-host binary placeholders and added refusal wording; `J-016`/`J-017` (`qa-e2e/go/extension_journeys_test.go`) pass cross-platform `go vet` on `lane/h-wave1`.
- **Blocked:** Execution of `J-016`/`J-017` requires Lane G's signed dev builds (`6KLGD3LLKF` on Mac, `Damned Ventures LLC` on Windows) with sibling `ward-engine` + `ward-browser-host` + `ward-mcp` + native-host manifests on disposable profiles.
- **Next:** Run `J-016` and `J-017` in disposable Chrome/Edge profiles as soon as Lane G's signed dev builds land.
- **RightKit changes waiting for publish:** None.
- **App-side files added:** `qa-e2e/go/extension_journeys_test.go` (Go QA journey driver only).
