# Ward Dependency and Licence Inventory

**Status (27 December 2026):** Computed directly from the committed lockfiles, package manifests, `.rightkit/advisory-exceptions.json`, and cached crates.io / Git manifests at Ward commit `3fa287c1b3472948f0b18e2f4a1a7f82` (`3fa287c`).

`cargo deny check` and `cargo audit` were **not run** in this edit-only documentation lane (all Rust builds and Gate runs are serialized on primary checkouts). This inventory is a verified static audit of lockfiles and manifests, not a substitute for canonical Gate execution.

---

## 1. Project Licence Record (Reconciled)

The December 2026 discrepancy between earlier drafts (GPL-3.0 vs. proprietary `legal/LICENSE.md`) is **resolved**:

* **Ward (`Orthic-Labs/ward`):** **Apache License, Version 2.0** (`Apache-2.0`).
  * Copyright holder / licensor: **Rotten Hand LLC d/b/a Orthic Labs**.
  * Verified across: `LICENSE`, `NOTICE`, `SECURITY.md`, `legal/LICENSE.md`, `legal/legal-manifest.json` (`schema: 2`, `effectiveDate: 2026-12-26`, `acceptanceVersion: ward-2026-12-26-v3`, `profile: oss`), `legal/THIRD_PARTY_NOTICES.md`, `package.json`, `web/package.json`, and `extension/package.json`.
  * Ward's 12 internal Rust workspace crates are `publish = false` (covered by the repository root `LICENSE` and ignored by `deny.toml` `private = { ignore = true }`).
* **RightKit (`bogusyogi/rightkit` / `Orthic-Labs/rightkit`):** All published RightKit Rust crates, the portable Rust sync server and Cloudflare Workers Rust WASM host (`rightkit-vault-sync-server` and `rightkit-vault-sync-worker`), `@rightkit/*` npm packages, and `RightKitSwift` declare **`MIT OR Apache-2.0`**, consumed by Ward under **Apache-2.0**.
* **`deny.toml` `[licenses] allow` policy:** `MIT`, `MIT-0`, `Apache-2.0`, `Apache-2.0 WITH LLVM-exception`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `Zlib`, `BSL-1.0`, `CC0-1.0`, `Unicode-3.0`, `Unicode-DFS-2016`, `OFL-1.1`, `MPL-2.0` (file-level copyleft, allowed unmodified), `Unlicense`, `CDLA-Permissive-2.0`. GPL, AGPL, and LGPL-only crates are disallowed.

---

## 2. Lockfile & Manifest Provenance Hashes (at `3fa287c`)

| Lockfile Provenance | Scope |
|---|---|
| `Cargo.lock sha256=0d2f983e26319b3956d8b237bc51cf1eda287c2509b257d4bde6aa498c8c5c90` | Root Rust workspace (matches `legal/THIRD_PARTY_NOTICES.md`) |
| `web/wasm/Cargo.lock sha256=277a61c086030f5414a10f9e1d3eee397c7a5e8d6abea7a1782c1220763f1c7b` | WebAssembly vault core (`ward-web-wasm-pin`) |
| `pnpm-lock.yaml sha256=48d458f3660fa91288d92604c1de536492578e86d5917fb2f2ec4f14881629f4` | Desktop frontend workspace (matches `legal/THIRD_PARTY_NOTICES.md`) |
| `web/pnpm-lock.yaml sha256=ac0b26b7dc0af7de8f20bef9dabf08979e391c48131805cc76e48849ad5a65b9` | Web vault frontend workspace |
| `extension/pnpm-lock.yaml sha256=5ce1cc68c47958d5227ec15bc20f6597ae167fdbea694fd691fa3abef4dff4d7` | Chromium MV3 browser extension workspace |
| `apple/Package.resolved sha256=bc0ccfbabe0b25bb9cf3d72422d815c15d4d63003871cdb5ab6d18a371b5c873` | Apple SwiftPM dependencies (format v3) |
| `legal/THIRD_PARTY_NPM_LICENSES.html sha256=0b62bbf853df83435ca9a4071bcec8344c27ef003684356948b96a7c7ee4e541` | Bundled production npm third-party licence appendix |

---

## 3. Rust Dependency Licence Tallies

### 3.1 Root Workspace `Cargo.lock` (700 `[[package]]` Entries)

* **Total entries:** **700**
  * **687** crates.io registry crates — **687 / 687** tallied from cached `Cargo.toml` manifests (`~/.cargo/registry/src/index.crates.io-1949cf8c6b5b557f/`, 0 missing).
  * **12** local workspace crates (`publish = false`, Apache-2.0): `ward 0.1.2`, `ward-android-ffi 0.1.0`, `ward-apple-ffi 0.1.0`, `ward-browser-host 0.1.2`, `ward-cli 0.1.2`, `ward-dev 0.0.0`, `ward-engine 0.1.2`, `ward-env 0.1.0`, `ward-mcp 0.1.2`, `ward-protocol 0.1.0`, `ward-win-passkey 0.1.0`, `ward-workload-broker 0.1.0`.
  * **1** allowed Git dependency (`deny.toml` `allow-git = ["https://github.com/bogusyogi/rightkit"]`): `tauri-runtime-wry 2.12.3` (`tag=trw-2.12.3-rk1`, commit `c2c31daf3db2117ad673e2822243a414aaa1858e`) — verified from cached Git checkout manifest (`vendor/tauri-runtime-wry/Cargo.toml`): **`Apache-2.0 OR MIT`**.

| Count | SPDX Licence Expression (687 Registry Crates) |
|---:|---|
| 340 | `MIT OR Apache-2.0` |
| 131 | `MIT` |
| 77 | `Apache-2.0 OR MIT` |
| 25 | `MIT/Apache-2.0` |
| 19 | `Zlib OR Apache-2.0 OR MIT` |
| 18 | `Unicode-3.0` |
| 13 | `MPL-2.0` |
| 10 | `Unlicense OR MIT` |
| 6 | `BSD-3-Clause` |
| 5 | `Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT` |
| 4 | `Apache-2.0` |
| 3 each | `Apache-2.0 OR ISC OR MIT`; `Apache-2.0/MIT`; `CC0-1.0 OR MIT-0 OR Apache-2.0`; `ISC` |
| 2 each | `(MIT OR Apache-2.0) AND Unicode-3.0`; `BSD-3-Clause OR Apache-2.0`; `BSD-3-Clause OR MIT OR Apache-2.0`; `CDLA-Permissive-2.0`; `MIT OR Apache-2.0 OR LGPL-2.1-or-later`; `MIT OR Apache-2.0 OR Zlib`; `MIT OR Zlib OR Apache-2.0`; `Unlicense/MIT`; `Zlib` |
| 1 each | `0BSD OR MIT OR Apache-2.0`; `Apache-2.0 / MIT`; `Apache-2.0 AND ISC`; `Apache-2.0 AND MIT`; `Apache-2.0 WITH LLVM-exception`; `BSD-3-Clause AND MIT`; `BSD-3-Clause/MIT`; `CC0-1.0 OR Apache-2.0 OR Apache-2.0 WITH LLVM-exception`; `MIT OR Apache-2.0 OR BSD-1-Clause` |

**Result:** **Zero** crates in `Cargo.lock` are licensed GPL, LGPL-only, or AGPL. Every multi-licence expression containing an excluded term (`LGPL-2.1-or-later`, `0BSD`, `BSD-1-Clause`) offers an allowed `MIT` / `Apache-2.0` alternative.

### 3.2 WebAssembly Workspace `web/wasm/Cargo.lock` (77 `[[package]]` Entries)

* **Total entries:** **77** (**76** crates.io registry crates — 76/76 tallied; **1** local crate `ward-web-wasm-pin 0.0.0`; **0** Git entries).

| Count | SPDX Licence Expression (76 Registry Crates) |
|---:|---|
| 50 | `MIT OR Apache-2.0` |
| 12 | `Apache-2.0 OR MIT` |
| 4 | `BSD-3-Clause` |
| 3 | `MIT` |
| 2 | `(MIT OR Apache-2.0) AND Unicode-3.0` |
| 1 each | `MIT OR Apache-2.0 OR BSD-1-Clause` (`fiat-crypto 0.3.0`); `MIT OR Apache-2.0 OR LGPL-2.1-or-later` (`r-efi 6.0.0`); `MIT/Apache-2.0`; `Unlicense OR MIT`; `Zlib OR Apache-2.0 OR MIT` |

**Result:** **Zero** MPL-2.0, GPL, LGPL-only, or AGPL crates in the WebAssembly bundle.

---

## 4. JavaScript / TypeScript and Apple SwiftPM Inventories

### 4.1 Node / pnpm Workspaces

| Workspace | Direct `dependencies` | Direct `devDependencies` | Locked Packages (`packages:` doc 2) | Licence Notes |
|---|---:|---:|---:|---|
| Root Desktop (`package.json`, `ward 0.1.2`) | **20** (13 `@rightkit/*`, 5 `@tauri-apps/*`, `react`, `react-dom`) | **13** (5 `@rightkit/*`, 8 third-party: Tailwind, Tauri CLI, `@types/*`, Vite, TypeScript) | **144** (20 `@rightkit/*`, 124 third-party) + 17 `pnpm@12.29.0` CLI binaries | `package.json`: `Apache-2.0`. Bundled production third-party licences recorded in `legal/THIRD_PARTY_NPM_LICENSES.html` (`@tauri-apps/*` Apache-2.0/MIT, `react`/`react-dom` MIT; 0 GPL/LGPL/AGPL hits). `@rightkit/*` packages are `MIT OR Apache-2.0`. |
| Web Vault (`web/package.json`, `ward-web 0.1.0`) | **5** (3 `@rightkit/*`: `platform-ui`, `vault-ui`, `vault-web`; 2 third-party: `react`, `react-dom`) | **8** (2 `@rightkit/*`: `release`, `theme`; 6 third-party: `@types/*`, Vite, TypeScript) | **80** (7 `@rightkit/*`, 73 third-party) + 17 `pnpm@12.29.0` CLI binaries | `web/package.json`: `Apache-2.0`. Production runtime ships only `@rightkit/*` (`MIT OR Apache-2.0`) and React (`MIT`). |
| MV3 Extension (`extension/package.json`, `ward-extension 0.1.0`) | **1** (`@rightkit/vault-extension-core 0.3.2`) | **2** (`@types/node`, `typescript`) | **24** (1 `@rightkit/*`, 23 third-party) + 17 `pnpm@12.29.0` CLI binaries | `extension/package.json`: `Apache-2.0`. Zero third-party runtime dependencies; compiled `tsc` output over `@rightkit/vault-extension-core` (`MIT OR Apache-2.0`). |

### 4.2 Apple SwiftPM (`apple/Package.resolved`, Format v3)

| Identity | Source Repository | Pinned Version & Revision | Licence |
|---|---|---|---|
| `rightkit` | `https://github.com/Orthic-Labs/rightkit` | `0.14.0` (`4bfc55b02a4b8ca77424de3d45c099a4249bf556`; tag `0.14.1` exists upstream in RightKit for next pin batch) | `MIT OR Apache-2.0` |

`apple/Package.swift` consumes five products from `rightkit` (`RightKitVaultProvider`, `RightKitVaultProviderFFI`, `RightKitCredentials`, `RightKitStore`, `RightKitEngineClient`) and zero third-party Swift packages.

---

## 5. Notable Licence Entries and Open Advisory Exceptions

### 5.1 Crates Requiring Licence Awareness

| Crate(s) & Version | Licence Expression | Assessment |
|---|---|---|
| `cssparser 0.37.0`, `cssparser-macros 0.7.1`, `dtoa-short 0.3.5`, `option-ext 0.2.0`, `selectors 0.38.0` | `MPL-2.0` | Weak file-level copyleft. Allowed unmodified by `deny.toml`; Ward makes no modifications to these crates. |
| `uniffi`, `uniffi_bindgen`, `uniffi_core`, `uniffi_internal_macros`, `uniffi_macros`, `uniffi_meta`, `uniffi_pipeline`, `uniffi_udl` (all `0.32.2`) | `MPL-2.0` | Eight crates pulled transitively for optional FFI/binding tooling. Allowed unmodified by `deny.toml`; Apple FFI currently uses the thin C ABI (`rightkit-vault-provider-ffi 0.2.0`, ABI 5). |
| `r-efi 5.3.0`, `r-efi 6.0.0` | `MIT OR Apache-2.0 OR LGPL-2.1-or-later` | Disjunctive licence; Ward elects `Apache-2.0` / `MIT`. |
| `fiat-crypto 0.3.0` | `MIT OR Apache-2.0 OR BSD-1-Clause` | Disjunctive licence; Ward elects `Apache-2.0` / `MIT`. |
| `adler2 2.0.1` | `0BSD OR MIT OR Apache-2.0` | Disjunctive licence; Ward elects `Apache-2.0` / `MIT`. |
| `webpki-roots 1.0.11`, `webpki-root-certs 1.0.11` | `CDLA-Permissive-2.0` | Permissive data licence for Mozilla root certificates; allowed by `deny.toml`. |
| `tauri-runtime-wry 2.12.3` | `Apache-2.0 OR MIT` (Git pin `bogusyogi/rightkit@c2c31da`) | Only Git source permitted in `deny.toml`; manifest verified directly as `Apache-2.0 OR MIT`. |

### 5.2 Open Security Advisory Exceptions (`.rightkit/advisory-exceptions.json`)

Mirrored identically in `deny.toml` (`[advisories].ignore`):

| Advisory ID | Crate & Version | Reverse Dependency Path | Rationale & Scope | Review Status |
|---|---|---|---|---|
| **`RUSTSEC-2024-0429`** | `glib 0.18.5` | `tauri` (Linux/BSD GTK target) -> `atk 0.18.2`, `cairo-rs 0.18.5`, `gdk 0.18.2`, `gdk-pixbuf 0.18.5`, `gdkx11 0.18.2`, `gio 0.18.4`, `gtk 0.18.2`, `javascriptcore-rs 1.1.2`, `libappindicator 0.9.0`, `pango 0.18.3`, `soup3 0.5.0`, `webkit2gtk 2.0.2` -> `glib 0.18.5` | Arrives strictly through Tauri's Linux/BSD-gated GTK dependency tree. Ward v1 desktop release targets are **macOS and Windows only** (Linux desktop is explicitly unsupported for v1). Exception is immediately invalidated if any GTK (Linux/BSD) target ships. | **ACTION REQUIRED:** `reviewBy` was `2026-12-04` (last renewed `2026-11-24`). Owner must renew `reviewBy` or upgrade the Tauri/GTK binding before release. |

---

## 6. RightKit Vault Pin Alignment (at `3fa287c`)

Root workspace manifests and `Cargo.lock` are in exact sync (52 `rightkit-*` crates in `Cargo.lock`, all `MIT OR Apache-2.0`). Key vault pins:

| Crate | Ward Manifest Pin(s) | Root `Cargo.lock` | `web/wasm/Cargo.lock` |
|---|---|---|---|
| `rightkit-password-vault` | transitive via `vault-engine`, `vault-provider`, `vault-wasm` | `0.3.6` | `0.3.5` *(lags root by 1 patch; unify in next RightKit batch)* |
| `rightkit-vault-engine` | `=0.4.0` (`crates/engine`, `src-tauri`, `crates/win-passkey`) | `0.4.0` | — |
| `rightkit-vault-sync` | transitive via `vault-engine`, `vault-wasm` | `0.1.9` | `0.1.4` *(lags root; unify in next RightKit batch)* |
| `rightkit-vault-provider` | `=0.1.2` (`crates/apple-ffi`, `crates/android-ffi`, `qa-e2e/crates/contracts`) | `0.1.2` | — |
| `rightkit-vault-provider-ffi` | `=0.2.0` (`crates/apple-ffi`) | `0.2.0` | — |
| `rightkit-vault-wasm` | `=0.3.0` (`web/wasm`) | — | `0.3.0` |
| `rightkit-passkeys` | `=0.2.5` (`crates/win-passkey`, transitive via `vault-provider`) | `0.2.5` | — |
| `rightkit-vault-native-host` | `=0.2.0` (`crates/browser-host`, `crates/engine`) | `0.2.0` | — |
| `rightkit-vault-cli` | `=0.2.1` (`crates/cli`, `qa-e2e/crates/contracts`) | `0.2.1` | — |
| `rightkit-vault-mcp` | `=0.3.0` (`crates/mcp`) | `0.3.0` | — |
| `rightkit-vault-workload` | `=0.1.1` (`crates/workload-broker`) | `0.1.1` | — |
| `rightkit-vault-import` | transitive via `vault-engine` | `0.2.1` | — |
| `rightkit-vault-health` | transitive via `vault-engine` | `0.2.0` | — |
| `rightkit-vault-agent` / `connectors` / `ssh` | transitive via `vault-engine` | `0.2.1` / `0.2.0` / `0.2.0` | — |

---

## 7. Checks Not Run in This Lane

* `cargo deny check` and `cargo audit` (must be executed through canonical Gate on primary checkouts before release).
* Full per-package SPDX tally of all dev-only transitive npm dependencies in `pnpm-lock.yaml` / `web/pnpm-lock.yaml` / `extension/pnpm-lock.yaml` (bundled production third-party npm licences are recorded in `legal/THIRD_PARTY_NPM_LICENSES.html`).
* Verification of upstream `NOTICE` file reproduction for every transitive Apache-2.0 dependency beyond `legal/THIRD_PARTY_NOTICES.md`.
