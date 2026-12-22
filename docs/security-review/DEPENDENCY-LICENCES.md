# RightPass dependency licences

Status: a reading of the lock file and the local crate cache on 2026-12-22. `cargo deny` and the gate were not run, so
nothing here is a gate result. No independent review has happened.

## 1. Inputs and hashes

* `APP/Cargo.lock`: 674 `[[package]]` entries. SHA-256 `bf3dfb0ad8e01d6596832c73ca031e5508073c8e00668f5979d215a15eeb6dbd`,
  the same value that `APP/legal/THIRD_PARTY_NOTICES.md` records as its Cargo.lock input.
* `APP/pnpm-lock.yaml`: SHA-256 `44be44b4d481a26e3c685b5536c21f4366cc1b39759fab592bde2b9cb13eb545`, the value recorded in the same notice.
* `APP/legal/THIRD_PARTY_NPM_LICENSES.html`: SHA-256 `4c14ccd80531e0cf23399818ffa94ea45175942504cca4db58b9d32756eb549b`.
  Its text contains 20 occurrences of "MIT", one "Apache License" and no "GPL" string, so it was not tallied per package here.
* `APP/deny.toml` `[licenses] allow`: MIT, MIT-0, Apache-2.0, Apache-2.0 WITH LLVM-exception, BSD-2-Clause, BSD-3-Clause, ISC,
  Zlib, BSL-1.0, CC0-1.0, Unicode-3.0, Unicode-DFS-2016, OFL-1.1, MPL-2.0, Unlicense, CDLA-Permissive-2.0.

## 2. Method

The lock file does not record licences. Each registry entry's `license` field was read from its cached manifest in
`~/.cargo/registry/src/index.crates.io-1949cf8c6b5b557f/<name>-<version>/Cargo.toml`. That is a read-only use of a cache on the
Mac, outside the worktree. All 661 registry entries matched a cached manifest that had a licence field. The 12 local
workspace crates have no source. One entry, `tauri-runtime-wry` 2.12.3, comes from git (`deny.toml` `allow-git`), and its
licence was not read.

## 3. Tally of registry crates by licence expression

The tally is of the lock as it stands. Its 661 registry entries do not include the RightKit packages that the app's
manifests now require at versions the lock does not yet carry (section 7).

| Count | Licence expression |
|---|---|
| 324 | MIT OR Apache-2.0 |
| 129 | MIT |
| 72 | Apache-2.0 OR MIT |
| 24 | MIT/Apache-2.0 |
| 19 | Zlib OR Apache-2.0 OR MIT |
| 18 | Unicode-3.0 |
| 13 | MPL-2.0 |
| 10 | Unlicense OR MIT |
| 6 | BSD-3-Clause |
| 5 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT |
| 4 | Apache-2.0 |
| 3 each | ISC; Apache-2.0/MIT; Apache-2.0 OR ISC OR MIT |
| 2 each | Zlib; Unlicense/MIT; MIT OR Zlib OR Apache-2.0; MIT OR Apache-2.0 OR Zlib; MIT OR Apache-2.0 OR LGPL-2.1-or-later; CDLA-Permissive-2.0; CC0-1.0 OR MIT-0 OR Apache-2.0; BSD-3-Clause OR MIT OR Apache-2.0; BSD-3-Clause OR Apache-2.0 |
| 1 each | MIT OR Apache-2.0 OR BSD-1-Clause; CC0-1.0 OR Apache-2.0 OR Apache-2.0 WITH LLVM-exception; BSD-3-Clause/MIT; BSD-3-Clause AND MIT; Apache-2.0 WITH LLVM-exception; Apache-2.0 AND MIT; Apache-2.0 AND ISC; Apache-2.0 / MIT; 0BSD OR MIT OR Apache-2.0; (MIT OR Apache-2.0) AND Unicode-3.0 |

No crate in the lock is licensed GPL, LGPL or AGPL on its own. The MPL-2.0 crates are listed in section 4.

## 4. Entries that need a decision or a check

| Crate and version | Licence expression | Note |
|---|---|---|
| cssparser 0.37.0, cssparser-macros 0.7.1, dtoa-short 0.3.5, option-ext 0.2.0, selectors 0.38.0 | MPL-2.0 | File-level copyleft. Allowed by `deny.toml`. Modifications, if any, must stay under MPL. |
| uniffi 0.32.2, uniffi_bindgen, uniffi_core, uniffi_internal_macros, uniffi_macros, uniffi_meta, uniffi_pipeline, uniffi_udl (all 0.32.2) | MPL-2.0 | Eight crates. The register allows UniFFI "only if binding surface proves benefit" (`docs/plans/2026-12-11-competitive/REGISTER.md`, the provenance paragraph). |
| adler2 2.0.1 | 0BSD OR MIT OR Apache-2.0 | Permissive option exists. 0BSD is not on the allow-list but is not needed. |
| fiat-crypto 0.3.0 | MIT OR Apache-2.0 OR BSD-1-Clause | Permissive option exists. |
| r-efi 5.3.0 and 6.0.0 | MIT OR Apache-2.0 OR LGPL-2.1-or-later | An LGPL option exists; the MIT option is the one to record. Confirm the gate reads an OR expression this way. |
| tauri-runtime-wry 2.12.3 | git source `github.com/bogusyogi/rightkit` | The one allowed git source. Its licence was not read. |

## 5. RightKit and project licence statements found in source

* The RightKit vault crates read here declare `license = "MIT OR Apache-2.0"`:
  `RK/rightkit-password-vault/Cargo.toml`, `rightkit-vault-sync`, `rightkit-vault-workload`, `rightkit-vault-wasm`,
  `rightkit-vault-agent`, `rightkit-passkeys`. Checked on 2026-12-22, the same licence is declared by the other new
  packages in section 7: `rightkit-vault`, `rightkit-vault-engine`, `rightkit-vault-import`, `rightkit-vault-health`,
  `rightkit-vault-ssh`, `rightkit-vault-connectors`, `rightkit-vault-cli`, `rightkit-vault-mcp`,
  `rightkit-vault-native-host`, `rightkit-vault-provider` and `rightkit-qa-host` (each `RK/<name>/Cargo.toml`).
  `rightkit-qa-driver` declares `publish = false` (`RK/rightkit-qa-driver/Cargo.toml:12`); it is not in section 7.
* `APP/docs/READINESS.md` line 70 records "Open source under GPL-3.0", and line 79 says the RightKit vault crates carry
  GPL-3.0. The manifests above show `MIT OR Apache-2.0`, so line 79 is out of date for those crates. The owner must
  decide the record. This is the licence choice listed as open in `docs/plans/2026-12-22-completion/PLAN.md`.
* `APP/legal/LICENSE.md` is the Right Suite Desktop License v1.0, a proprietary ownership notice. It is not GPL.
* The app's own crates are `publish = false` (for example `APP/crates/engine/Cargo.toml:6`).

## 6. Not done

* `cargo deny check` (the gate's licence check) was not run. Run it through `gate` on the Mac; this tally is not a substitute.
* The npm licence list was not tallied per package. `pnpm-lock.yaml` was not parsed.
* Transitive licence files (`NOTICE` text, Unicode data licence text) were not checked.

## 7. RightKit pins and the lock (checked 2026-12-22)

The app's manifests pin RightKit crates by exact version. `APP/Cargo.lock` does not yet carry those versions, so the
lock cannot be the source of the licence list for them until the integration owner regenerates it through `gate`. This
pass did not change the lock.

This table was made before the packages were published on 2026-12-22. The current pins are in the crate manifests and `Cargo.lock`:
password-vault 0.3.2, vault-sync 0.1.6, vault-cli 0.1.1, vault-provider 0.1.0 (Android and Apple crates), vault-wasm 0.1.6.

| Package | RightKit tree version | App manifest pin (file:line) | `APP/Cargo.lock` |
|---|---|---|---|
| `rightkit-password-vault` | 0.3.1 | `=0.3.1` (`crates/engine/Cargo.toml:31`; `crates/cli/Cargo.toml:19`) | 0.2.4 |
| `rightkit-vault-sync` | 0.1.4 | `=0.1.4` (`crates/engine/Cargo.toml:35`) | 0.1.2 |
| `rightkit-vault-agent` | 0.2.0 | `=0.2.0` (`crates/engine/Cargo.toml:37`) | 0.1.0 |
| `rightkit-vault-connectors` | 0.2.0 | `=0.2.0` (`crates/engine/Cargo.toml:38`) | 0.1.0 |
| `rightkit-vault-ssh` | 0.2.0 | `=0.2.0` (`crates/engine/Cargo.toml:39`) | 0.1.0 |
| `rightkit-vault-workload` | 0.1.0 | `=0.1.0` (`crates/engine/Cargo.toml:41`; `crates/workload-broker/Cargo.toml:20`) | not in lock |
| `rightkit-vault-engine` | 0.1.0 | `=0.1.0` (`crates/engine/Cargo.toml:33`) | not in lock |
| `rightkit-vault-cli` | 0.1.0 | `=0.1.0` (`crates/cli/Cargo.toml:21`) | not in lock |
| `rightkit-vault-mcp` | 0.1.0 | `=0.1.0` (`crates/mcp/Cargo.toml:20`) | 0.1.0 |
| `rightkit-vault-native-host` | 0.1.3 | `=0.1.3` (`crates/browser-host/Cargo.toml:17`) | 0.1.1 |
| `rightkit-passkeys` | 0.2.1 | `=0.2.1` (`crates/android-ffi/Cargo.toml:21`; `crates/apple-ffi/Cargo.toml:21`) | 0.2.0 |
| `rightkit-vault-wasm` | 0.1.6 | `=0.1.3` (`web/wasm/Cargo.toml:20`) | not in lock |
| `rightkit-vault-health` | 0.2.0 | no app manifest | 0.1.0 |
| `rightkit-vault-import` | 0.2.0 | no app manifest | 0.1.1 |
| `rightkit-vault` | 0.3.0 | no app manifest | not in lock |
| `rightkit-vault-provider` | 0.1.0 (untracked in the RightKit tree) | no app manifest | not in lock |
| `rightkit-qa-host` | 0.1.0 | no app manifest | not in lock |

Notes:

* The `rightkit-vault-wasm` pin (`=0.1.3`) differs from the tree (`0.1.6`). Which one the web build should use is the
  owner's decision; this pass does not choose it.
* `rightkit-qa-host` is a dev-only QA session (its description). No app manifest names it, so it is not in a shipped build.
* Each row's licence is `MIT OR Apache-2.0` (section 5). Their transitive dependencies are not in the tally above.
* Checked this pass: `APP/Cargo.lock` SHA-256 `bf3dfb0ad8e01d6596832c73ca031e5508073c8e00668f5979d215a15eeb6dbd` and 674 `[[package]]` entries (the figures in section 1);
  12 entries without a `source` line and one `source = "git` entry (`tauri-runtime-wry`), as section 2 says.
* Not done: `cargo deny` or `gate` on the new versions; no lock regeneration; no tally of the packages in this table.
