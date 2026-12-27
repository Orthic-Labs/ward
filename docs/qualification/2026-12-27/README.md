# Ward qualification evidence, 27 December 2026

Evidence only. The product and shipping requirements are in [WARD-FINAL-SHAPE.md](../../WARD-FINAL-SHAPE.md).

Supersedes the blocked 25 December 2026 dependency-fetch state recorded in [2026-12-25/README.md](../2026-12-25/README.md).

## Verified code commit

- **Ward commit:** `9934e2a489a230e647ef140f9396eb35de7194b7` (branch `ward/land-vault-engineering`, PR #53; synthetic journeys executed on code commit `4b354891ccd7bbccb43122cd8a23ae1ea63fd5b1` with no app/engine code changes since)
- **RightKit upstream releases adopted:**
  - `@rightkit/ci 0.5.6` and `@rightkit/release 0.6.120-rc.58` (registers `Orthic-Labs/ward`, pins hosted Gate `b4b51e87` / `0.6.38`, prints failing check names/logs, auto-names hosted workspaces)
  - `@rightkit/vault-extension-core 0.3.2` (gesture-only MV3 extension)
  - `rightkit-vault-native-host 0.2.0`, `rightkit-vault-mcp 0.3.0` (PR #3497, app-supplied `com.orthiclabs.ward.vault` and `ward-vault-mcp`)
  - `rightkit-password-vault 0.3.6`, `rightkit-vault-sync 0.1.9`, `rightkit-vault-provider 0.1.2`, `rightkit-vault-provider-ffi 0.2.0` (ABI 5), `rightkit-vault-engine 0.4.0` (PR #3498, opt-in SQLite record store + native sync authority + bounded chooser + `VaultCommands` invalidation recovery)
  - `RightKitSwift 0.14.0` (`4bfc55b02a4b8ca77424de3d45c099a4249bf556`, ABI 5, pinned in `apple/Package.swift` and `apple/Package.resolved`)
  - `rightkit-logs 0.4.9`

## Mac Gate (16/16 buildable workspaces pass)

Recorded in [gate-stored-4b354891.json](gate-stored-4b354891.json). Every one of the 16 macOS-buildable workspaces passed preflight, compile, and tests (`status: "pass"`, `build_status: "pass"`, `tests_status: "pass"`):

- `qa-checks`, `qa-go`
- `ward`, `ward-dev`, `ward-cli`, `ward-engine`, `ward-mcp`, `ward-browser-host`
- `ward-contracts`, `ward-win-passkey`, `ward-workload-broker`
- `ward-apple-ffi`, `ward-android-ffi`, `ward-env`, `ward-protocol`, `web-wasm`

Preflight included `release-root` (ownership, registry, legal notices/manifest, M10), `extension-policy` (14/14 static + packaged policy checks), `window-behaviour` (4/4), TypeScript checks (`types-root`, `types-extension`, `types-web`), formatting, and lockfile integrity.

- `qa-web`: scoped to `systems = ["linux"]` in `.gate.toml` (OS-independent browser bundle requiring `wasm-bindgen-cli`); **passed on GitHub Actions** in `web.yml` run [52105644634](https://github.com/Orthic-Labs/ward/actions/runs/52105644634) (2m44s on `9934e2a4`, pinned `wasm-bindgen-cli`, WASM + web build + build check + checksum-verified Go `1.27.5` `go vet ./checks` and `go test -count=1 -run ^TestWeb ./checks`).

## GitHub Actions CI runs (PR #53)

| Workflow | Run | Status | Details |
| --- | --- | --- | --- |
| `extension.yml` | [52105641253](https://github.com/Orthic-Labs/ward/actions/runs/52105641253) | **pass** | 19 s on `9934e2a4` |
| `web.yml` | [52105644634](https://github.com/Orthic-Labs/ward/actions/runs/52105644634) | **pass** | 2 m 44 s on `9934e2a4` (WASM + web build + dist check + Go `1.27.5` `TestWeb`) |
| `ci.yml` (`preflight` + `macos-15` + `windows-2025`) | [52105637611](https://github.com/Orthic-Labs/ward/actions/runs/52105637611) | **fail** | On `9934e2a4`, Ubuntu `preflight` **passed** (1 m 23 s). `ci (windows-2025, 24)` failed in `@rightkit/ci 0.5.6` step `Read reusable cache paths from the pinned gate` (`ci.yml:333`): `gate paths --json` exited 2 (`gate: unknown command "paths"`) on pinned Gate `b4b51e87` (`0.6.38`). `ci (macos-15, 24)` was cancelled after 15 m 01 s with 0 steps run. Reported to RightKit (`18de57d6-f9e8-40a4-aa78-70548733d554`). |

## Synthetic end-to-end journeys (J-001, J-008, J-009)

Executed against the Gate-stored `ward-dev` and `qa-go` artifacts of `4b354891ccd7bbccb43122cd8a23ae1ea63fd5b1` with `WARD_QA_JOURNEYS=1`. Full receipt: [result.json](result.json).

| Journey | Status | Duration | Log | What it proved |
| --- | --- | --- | --- | --- |
| **J-001** | **pass** | 522 ms | [J-001.1.log](J-001.1.log) | Real `ward-dev` sidecar + non-disclosing CLI contract on a disposable synthetic profile |
| **J-008** | **pass** | 1064 ms | [J-008.1.log](J-008.1.log) | Portable synthetic vault create, binary attachment save, sealed backup (synthetic secrets absent), drill, missing-attachment/wrong-password/corrupt-archive refusals, fresh-profile restore, overwrite refusal, restart, unlock, and byte-exact attachment readback |
| **J-009** | **pass** | 1033 ms | [J-009.1.log](J-009.1.log) | Native SQLite record-store (`WARD_DEV_NATIVE_RECORD_STORE=1`, verified `SQLite format 3\0` header) create, attachment save, sealed backup, drill, refusals, fresh-profile restore into a second SQLite record store (verified `SQLite format 3\0` header), restart, unlock, and byte-exact attachment readback |

## Explicitly not covered by this evidence (tracked follow-ups)

- **GUI journeys (`J-002`, `J-003`, `J-004`, `J-005`, `J-006`, `J-007`, `P46`):** not run (require GUI session or installed `/Applications/Ward.app`).
- **Native record-store runtime toggle:** `WARD_DEV_NATIVE_RECORD_STORE=1` remains compiled behind the tester identity check for qualification; per `WARD-FINAL-SHAPE.md` §2A, remove the runtime toggle before shipping a release build once the native store is made default.
- **Android application ID vs. namespace:** `android/app/build.gradle.kts` sets `applicationId = "com.orthiclabs.ward"` while `namespace = "com.orthiclabs.ward.android"`. Decide and freeze before the first Google Play upload.
- **Mobile & browser device proofs:** Apple Xcode/iPhone build (including verifying `VaultCopyFFI.indexedPasswordCandidates` inside a verified session), Android Gradle/device build, disposable Chrome/Edge installed fill + store IDs, Cloudflare sync worker provisioning, Linux peer admission/clipboard/`glib` advisory, and independent cryptography review remain pending.
