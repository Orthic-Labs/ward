# Ward Reproducible Build, Checksums, SBOM & Provenance

Procedure for independent two-environment build reproducibility verification, SHA-256 checksum generation, CycloneDX 1.6 SBOM / dependency inventory, and SLSA v1 in-toto provenance before any public distribution (per `docs/WARD-FINAL-SHAPE.md` §7).

---

## 1. Pinned Build Inputs & Toolchain

Every reproducible build starts from an exact Git commit SHA on `Orthic-Labs/ward` with zero uncommitted changes, zero local `[patch]` / `pnpm` overrides, and locked dependency resolution:

| Input | Pinned Value / File | Enforcement |
|---|---|---|
| Rust toolchain | `1.100.1` (`rustfmt`, `clippy`) | `rust-toolchain.toml`, `cargo ... --locked` |
| Cargo release profile | `[profile.release]` (`panic = "unwind"`, `strip = "symbols"`) | Root `Cargo.toml` (single build profile per Gate contract) |
| Node / pnpm | `pnpm@12.29.0`, Node `>=20` (`>=24` for `extension/`) | `package.json`, `pnpm install --frozen-lockfile` |
| Rust lockfiles | `Cargo.lock`, `web/wasm/Cargo.lock`, `qa-e2e/Cargo.lock` | `--locked` |
| JS lockfiles | `pnpm-lock.yaml`, `extension/pnpm-lock.yaml`, `web/pnpm-lock.yaml` | `--frozen-lockfile` |
| Native mobile locks | `apple/Package.resolved`, `android/app/gradle.lockfile` | SwiftPM / Gradle dependency locking |
| Bundled manifests & legal | `src-tauri/tauri.conf.json`, `extension/native-host-manifests/**`, `legal/**` | Declared in `right-release.config.json` `buildInputs.include` |

Recommended deterministic build environment variables (identical in both clean environments):
- `SOURCE_DATE_EPOCH=<unix-timestamp-of-git-commit>` (`git show -s --format=%ct HEAD`)
- `TZ=UTC`
- `LC_ALL=C`
- `CARGO_INCREMENTAL=0`
- `RUSTFLAGS="--remap-path-prefix=<checkout-root>=/ward-src --remap-path-prefix=$HOME/.cargo=/cargo"` (record exact `RUSTFLAGS` in the verification log; confirm both environments use identical path-prefix remapping and identical target triple)

---

## 2. Two-Clean-Environment Verification Procedure

Run the identical pinned commit in **two independent clean environments** (Environment A and Environment B: separate clean work directories/checkouts with no pre-existing `dist/`, `target/`, or `node_modules/`, ideally on two distinct machines or clean VMs/containers of the same OS and architecture).

### 2.1 Unsigned Reproducible Units to Compare
Compare byte-for-byte SHA-256 digests of the **unsigned** compiled outputs **before** platform signing and timestamping:

| Surface | Target Triple / Platform | Unsigned Units Compared |
|---|---|---|
| macOS desktop | `aarch64-apple-darwin` | `ward`, `ward-engine`, `ward-browser-host`, `ward-cli`, `ward-mcp`, frontend `dist/` files, bundled native-host manifests |
| Windows desktop | `x86_64-pc-windows-msvc` | `ward.exe`, `ward-engine.exe`, `ward-browser-host.exe`, `ward-cli.exe`, `ward-mcp.exe`, frontend `dist/` files, bundled native-host manifests |
| Chromium MV3 extension | OS-independent | Every file under `extension/dist/` (`manifest.json`, `background.js`, `popup.html`, `popup.js`, `popup.css`, `content.js`, icons, vendored core modules) |
| Web vault | OS-independent (`wasm32-unknown-unknown`) | Every file under `web/dist/` and `web/dist/build-manifest.json` (built with pinned `wasm-bindgen-cli =0.2.130`) |

### 2.2 Step-by-Step Verification
1. **Checkout cleanly in Environment A and Environment B:**
   ```sh
   git clone https://github.com/Orthic-Labs/ward.git ward-repro-a
   cd ward-repro-a && git checkout --detach <COMMIT_SHA>
   ```
   Repeat in a separate path (e.g., `ward-repro-b` or a second clean host).
2. **Build unsigned units with locked dependencies:**
   - Desktop frontend: `pnpm install --frozen-lockfile && pnpm run build`
   - Extension: `pnpm --dir extension install --frozen-lockfile && pnpm --dir extension run build`
   - Web vault: `pnpm --dir web install --frozen-lockfile && pnpm --dir web run build:release`
   - Desktop Rust binaries: run via canonical Gate / `right-release` unsigned build stage (`--locked --release`).
3. **Hash every unsigned unit in both environments:**
   - macOS / POSIX:
     ```sh
     find dist -type f | LC_ALL=C sort | xargs shasum -a 256 > repro-dist.sha256
     shasum -a 256 target/aarch64-apple-darwin/release/{ward,ward-engine,ward-browser-host,ward-cli,ward-mcp} > repro-bins.sha256
     ```
   - Windows (PowerShell):
     ```powershell
     Get-ChildItem target\x86_64-pc-windows-msvc\release\*.exe | Sort-Object Name |
       ForEach-Object { "{0}  {1}" -f (Get-FileHash -Algorithm SHA256 $_.FullName).Hash.ToLower(), $_.Name } |
       Set-Content -Encoding UTF8 repro-bins.sha256
     ```
4. **Diff `repro-*.sha256` between Environment A and Environment B:**
   - **Pass criterion:** `diff -u env-a/repro-*.sha256 env-b/repro-*.sha256` is empty.
   - **If any file differs:** Inspect with `diffoscope` (or `objdump` / `otool -l` / `llvm-readobj`) to isolate non-determinism (embedded paths, timestamps, build IDs, or linker order) and fix before declaring reproducibility. Never waive unexplained binary diffs.

### 2.3 Expected Differences in Final Signed Artifacts
Documented per `docs/WARD-FINAL-SHAPE.md` §7: once unsigned units match byte-for-byte, the final distributed artifacts are expected to differ from the unsigned units (and across independent signing runs) **only** in the following verifiable signing/packaging layers:
- **macOS (`Ward.app`, `Ward_<v>_aarch64.dmg`, `Ward.app.tar.gz`):** Mach-O `LC_CODE_SIGNATURE` blobs (containing CMS signature + Apple secure timestamp), `CodeResources`, stapled notarisation ticket on `.dmg`, and DMG/HFS+ filesystem metadata timestamps. Stripping `LC_CODE_SIGNATURE` or comparing the pre-sign Mach-O code segments against the sealed `sign-candidate` / `@rightkit/release` pre-sign hash proves equivalence.
- **Windows (`ward.exe`, sidecars, `Ward_<v>_x64-setup.exe`):** PE `IMAGE_DIRECTORY_ENTRY_SECURITY` (Authenticode PKCS#7 signature + RFC 3161 counter-signature timestamp) and PE optional-header checksum; NSIS outer installer header/uninstaller Authenticode signatures. Comparing Authenticode-stripped PE hashes (or `@rightkit/release` `sign-windows` `before.sha256` receipt entries) against the unsigned unit hashes proves equivalence.
- **Minisign `.sig` files:** Signature metadata/timestamp headers differ per signing invocation, while verifying against the exact final artifact bytes under pinned public key `29395F9FF466261D`.

---

## 3. SHA-256 Checksums

For every release candidate, publish a `SHA256SUMS` manifest covering all distributed artifacts:
- `Ward_<version>_aarch64.dmg`
- `Ward.app.tar.gz` and `Ward.app.tar.gz.sig`
- `Ward_<version>_x64-setup.exe` and `Ward_<version>_x64-setup.exe.sig`
- `ward-extension-<version>-mv3.zip`
- `ward-<version>-<target>.cdx.json` (SBOM)
- `ward-<version>-<target>.intoto.jsonl` (SLSA provenance)

Verification commands for users and reviewers:
- macOS: `shasum -a 256 -c SHA256SUMS`
- Windows: `Get-FileHash -Algorithm SHA256 <file>` compared against `SHA256SUMS`

---

## 4. SBOM & Dependency Inventory

### 4.1 Release Artifact CycloneDX 1.6 SBOM
`@rightkit/release` (`supply-chain-evidence.mjs`) provides `materializeCycloneDxSbom` and `validateCycloneDxSbom`, generating a deterministic **CycloneDX 1.6** document (`*.cdx.json`) binding:
- Root application component (`pkg:generic/ward@<version>?target=<target>`), `rightkit:target`, and full 40-char `rightkit:sourceCommit`.
- Every release file component with `SHA-256` digest (`urn:sha256:<digest>`) and exact byte size (`rightkit:sizeBytes`).

### 4.2 Source & Transitive Dependency Inventory
Generate and archive alongside the release record from the exact pinned commit:
- **Rust transitive dependencies:** `cargo metadata --format-version 1 --locked` (or CycloneDX Rust SBOM from `Cargo.lock` + `web/wasm/Cargo.lock`), reconciled against `docs/security-review/DEPENDENCY-LICENCES.md` and `legal/THIRD_PARTY_NOTICES.md`.
- **npm transitive dependencies:** `pnpm list --lockfile-only --depth Infinity --json` for root (`pnpm-lock.yaml`), `extension/` (`extension/pnpm-lock.yaml`), and `web/` (`web/pnpm-lock.yaml`), reconciled against `legal/THIRD_PARTY_NPM_LICENSES.html`.
- **Legal notice digest check:** Confirm `legal/legal-manifest.json` SHA-256 hashes match `legal/LICENSE.md`, `legal/PRIVACY_NOTICE.md`, `legal/THIRD_PARTY_NOTICES.md`, and `legal/THIRD_PARTY_NPM_LICENSES.html` (also verified automatically by `@rightkit/release` `legal-documents` admission check).

---

## 5. Provenance Checklist

For every release build cut from `Orthic-Labs/ward`:
- [ ] **in-toto v1 / SLSA v1 statement (`*.intoto.jsonl`):** Generated and validated via `@rightkit/release/supply-chain-evidence.mjs` (`materializeInTotoSlsaProvenance` / `validateInTotoSlsaProvenance`):
  - `_type`: `https://in-toto.io/Statement/v1`
  - `predicateType`: `https://slsa.dev/provenance/v1`
  - `subject`: exact release artifact basenames and `sha256` digests
  - `resolvedDependencies`: `git+https://github.com/Orthic-Labs/ward@<40-char-commit-sha>`
  - `invocationId`: deterministic `urn:sha256:...`
- [ ] **`@rightkit/release` sealed release manifest:** Preserved with:
  - `commit` (40-char SHA) and `inputHashes` (covering `buildInputs.include`, including `extension/native-host-manifests/**`, `legal/**`, lockfiles, and `rust-toolchain.toml`)
  - `toolVersions` and `gateAdmission` digest
  - Platform signing receipts (`before.sha256` -> `after.sha256`, `TeamIdentifier=6KLGD3LLKF` + notarisation receipt on Mac; Authenticode `Damned Ventures LLC` pre-package & installer receipts on Windows)
  - Updater minisign verification under key ID `29395F9FF466261D`
- [ ] **Two-environment reproducibility log:** Both environments' OS versions, hardware/arch, `SOURCE_DATE_EPOCH`, `RUSTFLAGS`, unsigned `SHA256SUMS` diff (empty), and signed artifact `SHA256SUMS` archived with the release record.
- [ ] **Public release admission:** Independent external security review (Lane I) completed and explicit owner approval recorded before any public release or external store publication.
