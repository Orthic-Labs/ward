# Ward: parallel lanes handoff

Updated 2026-12-27 (23:30 IST). Written solely by Lane H (coordinator). Pre-dispatch 27 Dec baseline preserved in [docs/qualification/2026-12-27/README.md](qualification/2026-12-27/README.md). Linux desktop is **unsupported for v1** (`.rightgit.json` and `.github/workflows/ci.yml` untouched).

---

## Lane A — Cloudflare sync service (user-owned, TS/D1 v1 exception)
- **Works now:** Single-owner profile (`SHARD_COUNT=1`, free-plan `MAX_SAVE_RECORDS=35`), strict single-origin CORS, one-time `POST /v2/owner/claim` (migration `0005`), `scripts/cf-deploy.mjs` (`deploy`/`upgrade`/`rollback`/`backup`/`restore`), and `rightkit-sync-backup/1` hash-chain restore pass `tsc` and **105/105** Node tests on macOS (`bogusyogi/rightkit#3530`, `9c2e7dc7a`); `cf-deploy.mjs --dry-run` verified against `deploy/cloudflare/ward-cloudflare.json` (`lane/h-wave1`).
- **Blocked:** Live Cloudflare deploy, edge CPU measurement, live witness/upgrade/restore — needs Adrian's Cloudflare API token + test account/domain and `wrangler`.
- **Next:** Run live one-command deploy, witness suite, upgrade/rollback, and backup/restore once Cloudflare credentials arrive.
- **RightKit changes waiting for publish:** `@rightkit/sync-worker` (`bogusyogi/rightkit#3530`, queued with `rightkit (Claude B)`).
- **App-side files added:** `deploy/cloudflare/ward-cloudflare.json` (Ward naming/config constants only), `deploy/cloudflare/README.md` (plain-language deploy guide referencing RightKit CLI).

## Lane B — Mac hub
- **Works now:** 0 Rule-2.1 violations across `src/` and `src-tauri/src/`; `J-006` fixed for uninstalled hosts; `J-010`..`J-015` Go journeys (two-device sync/conflict, offline/revocation/recovery, daily CRUD/TOTP/attachments, 5-manager batch import, GUI backup/restore, accessibility) compile and pass `go vet` on macOS & Windows (`lane/h-wave1`).
- **Blocked:** GUI journeys (`J-002`..`J-005`, `J-007`, `J-014`, `J-015`, `P46`) need an interactive Mac GUI session with Accessibility/Screen Recording and `WARD_QA_RIGHT_CTL`; Touch ID needs locally `6KLGD3LLKF`-signed `ward-dev`.
- **Next:** Run headless `J-001`, `J-006`, `J-008`, `J-009`, `J-012`, `J-013` on Mac Gate-stored `ward-dev` right after Wave-1 build passes; then run GUI journeys once GUI session is granted.
- **RightKit changes waiting for publish:** None from Lane B (native SQLite default comes via Lane F `bogusyogi/rightkit#3529`).
- **App-side files added:** `qa-e2e/go/sync_journeys_test.go`, `qa-e2e/go/daily_journeys_test.go` (Go QA journey drivers only; zero app logic).

## Lane C — Windows hub
- **Works now:** `crates/win-passkey/src/` audited (0 Rule-2.1 hits), stale toolchain docs fixed, `MIN_WINDOWS_BUILD_TEXT = "10.0.26100.6725"` wired; `W-001`..`W-004` added in `qa-e2e/go/windows_journeys_test.go` (`go vet` macOS/Windows/Linux + `GOOS=windows` compile pass on `lane/h-wave1`). RightKit `crates/rightkit-passkeys` 4-item hardening PR in progress (`lane/c-passkeys`).
- **Blocked:** Dell Gate build & headless/GUI Windows journeys held while Dell build queue clears (2 builds ahead on Dell per `rightkit (Claude B)`), plus Dell GUI session and Windows signing cert (Lane G) for MSIX passkey registration.
- **Next:** Open `rightkit-passkeys` PR for `rightkit (Claude B)`, then run Dell Gate + headless `J-001`, `J-006`, `J-008`, `J-009`, `W-001`, `W-004` when Dell clears.
- **RightKit changes waiting for publish:** `rightkit-passkeys` (in progress on `lane/c-passkeys`).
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

## Lane G — Signing, packaging and updates
- **Works now:** `right-release.config.json` updated (`updaterKeyId = 29395F9FF466261D`, `extension/native-host-manifests/**` added to `buildInputs`, nested `6KLGD3LLKF` dev sidecar verification, versioned R2 rollback routes), `packaging/{RELEASE-VERIFICATION.md,REPRODUCIBLE-BUILD.md}` added; `@rightkit/release` config validation, `xmllint`, and extension key ID derivation (`becijghjkckiomdffkbplnnojembaceh`) pass (`lane/h-wave1`).
- **Blocked:** Owner decisions on Decision 8 recommendations (Rec #1: Sparse MSIX + NSIS; Rec #2: freeze Android `applicationId = com.orthiclabs.ward` / `namespace = com.orthiclabs.ward.android`) and owner signing sessions (macOS Aqua `6KLGD3LLKF`, Windows Authenticode `Damned Ventures LLC`, minisign key, App Store Connect).
- **Next:** Produce locally signed Mac/Windows dev builds once Adrian's signing sessions are open to unblock Lanes B, C, and J.
- **RightKit changes waiting for publish:** None.
- **App-side files added:** `packaging/RELEASE-VERIFICATION.md`, `packaging/REPRODUCIBLE-BUILD.md` (packaging/verification docs only).

## Lane H — Integration (Coordinator)
- **Works now:** Hour-1 hygiene done; `docs/WARD-FINAL-SHAPE.md` §7 + `.rightkit-local-build.json` updated; 4 RightKit PRs (`#3529`–`#3532`) opened and queued with `rightkit (Claude B)`; Wave-1 Ward lanes (`H-hour1`, `A`, `B`, `C`, `G`, `I`, `J` + `journeys.toml` `J-010`..`J-017`, `W-001`..`W-004`) integrated onto `lane/h-wave1` with 0 new Rule-2.1 grep hits.
- **Blocked:** Ward PR #53 (`3fa287c`) open on GitHub pending merge; Wave-2 Ward pin adoption (`lane/d-web-vault`, `lane/e-ios`, Lane F toggle removal) awaits `#3529`–`#3532` publishes.
- **Next:** Complete Mac Gate build on `lane/h-wave1` and run headless journeys (`J-001`, `J-006`, `J-008`, `J-009`, `J-012`, `J-013`).
- **RightKit changes waiting for publish:** Batch 1 (`#3529`, `#3530`, `#3531`, `#3532`) + `rightkit-passkeys` PR incoming.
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
