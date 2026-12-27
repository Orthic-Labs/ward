# Ward Release & Signing Verification

Operational checklist for signing, packaging, auto-update verification, and store readiness across Ward's shipping surfaces.

> **Hosting boundary (Locked Decision 7):** Orthic hosts **zero** user vaults or sync services. Orthic's release infrastructure (`r2-rightapps` and `https://api.orthiclabs.com/v1/apps/ward/releases/latest.json?platform={{target}}`) serves signed desktop installers and signed update manifests only.
>
> **Linux desktop (Locked Decision 4):** Unsupported for v1. `packaging/linux/ward.desktop` is kept intact for reference only; no Linux release artifacts are published for v1.
>
> **Credential hygiene:** Private signing keys, notarisation credentials, Authenticode certificates, App Store Connect API keys, and updater minisign private keys live exclusively in owner-controlled OS keychains / hardware-backed signing sessions. Agents prepare configs, unsigned builds, and checklists; Adrian executes all signing and store-upload actions. Updater signing keys are read from the OS credential provider (`rightkit-credentials`, namespace `rightsuite-updater-key`), never from files or environment variables.

---

## 1. Identifier Freeze Table

Confirm every identifier below before any first store upload or public release. Cross-checked against live source (`src-tauri/tauri.conf.json`, `right-release.config.json`, `crates/engine/src/owner.rs`, `crates/protocol/src/lib.rs`, `apple/project.yml`, `apple/Sources/WardProviderCore/ProviderConfiguration.swift`, `crates/win-passkey/src/lib.rs`, `extension/manifest.json`, `extension/native-host-manifests/com.orthiclabs.ward.vault.json`, and `android/app/build.gradle.kts`).

| Surface | Identifier / Setting | Frozen Value | Source of Truth |
|---|---|---|---|
| Product / App Key | `app` / `productName` | `ward` / `Ward` | `right-release.config.json`, `src-tauri/tauri.conf.json` |
| Desktop Bundle ID | macOS & Windows bundle ID | `com.orthiclabs.ward` | `src-tauri/tauri.conf.json`, `crates/protocol/src/lib.rs` |
| macOS Team ID | Apple Developer Team | `6KLGD3LLKF` | `crates/engine/src/owner.rs`, `apple/project.yml` |
| macOS Notarisation | Notarytool keychain profile | `apple-dev-notary` | `right-release.config.json` (`targets.mac.notarize.profile`) |
| Windows Authenticode | Release signer CN | `Damned Ventures LLC` | `crates/engine/src/owner.rs` (`suite_peer_policy`) |
| Windows Publisher | Installer metadata publisher | `Rotten Hand LLC d/b/a Orthic Labs` | `src-tauri/tauri.conf.json`, `legal/legal-manifest.json` |
| Windows Passkey CLSID | COM `IPluginAuthenticator` CLSID | `7c3e9a52-5b1d-4f0e-9a64-3d2b8e1f6c07` | `crates/win-passkey/src/lib.rs`, `packaging/windows/AppxManifest.passkey-provider.fragment.xml` |
| Desktop Updater Feed | Tauri updater endpoint | `https://api.orthiclabs.com/v1/apps/ward/releases/latest.json?platform={{target}}` | `src-tauri/tauri.conf.json` |
| Desktop Updater Key | Minisign key ID | `29395F9FF466261D` | `right-release.config.json`, `src-tauri/tauri.conf.json` |
| R2 Distribution | Release provider & routes | `r2-rightapps` (`ward/installers/{mac,windows}/{current,versions/<v>}/`, `ward/updates/{mac,windows}/current/`) | `right-release.config.json` |
| Native Messaging Host | Chromium host ID & binary | `com.orthiclabs.ward.vault` (`ward-browser-host`) | `crates/protocol/src/lib.rs`, `extension/native-host-manifests/com.orthiclabs.ward.vault.json` |
| Chrome MV3 Extension | Extension ID (derived from `manifest.json` RSA public `key`) | `becijghjkckiomdffkbplnnojembaceh` | `extension/manifest.json` (verified match in `allowed_origins`) |
| iOS Host App | `Ward-iOS` bundle ID | `com.orthiclabs.ward` | `apple/project.yml` (guarded by `TestTheAppleIdentifiersAgree`) |
| iOS AutoFill Extension | `WardAutoFill-iOS` bundle ID | `com.orthiclabs.ward.autofill` | `apple/project.yml` |
| Apple App Group | iOS / macOS App Group | `group.com.orthiclabs.ward` (iOS), `6KLGD3LLKF.group.com.orthiclabs.ward` (macOS) | `apple/App/iOS/Ward.entitlements`, `apple/Extension/*/WardAutoFill.entitlements`, `ProviderConfiguration.swift` |
| Apple Shared Keychain | Shared keychain access group | `$(AppIdentifierPrefix)com.orthiclabs.ward.shared` (`6KLGD3LLKF.com.orthiclabs.ward.shared`) | `apple/App/iOS/Ward.entitlements`, `ProviderConfiguration.swift` |
| Android (Deferred v1+) | `applicationId` / `namespace` | `com.orthiclabs.ward` / `com.orthiclabs.ward.android` (pending Decision 8 confirmation before first Play upload) | `android/app/build.gradle.kts` |

---

## 2. macOS Release & Signed Dev Builds (`aarch64-apple-darwin`)

### 2.1 Signed & Notarised Release Build
Contract: `macos-developer-id-notarized-portable-v1` (`right-release.config.json` `targets.mac`).

Prerequisites (Adrian's logged-in macOS Aqua session):
- Valid `Developer ID Application` certificate for team `6KLGD3LLKF` in Keychain.
- Configured `notarytool` profile `apple-dev-notary`.
- Clean canonical checkout on the target commit with passing Gate receipt.

Verification checklist (run on an isolated disposable macOS test account — never over a daily profile or daily vault):
- [ ] `right-release` stages all four sidecars (`ward-engine`, `ward-browser-host`, `ward-cli`, `ward-mcp`) and builds `Ward.app` + `Ward_<version>_aarch64.dmg` + `Ward.app.tar.gz` + `Ward.app.tar.gz.sig`.
- [ ] `codesign --verify --deep --strict --verbose=2 /Applications/Ward.app` exits `0`.
- [ ] `codesign -dv --verbose=4 /Applications/Ward.app` reports `TeamIdentifier=6KLGD3LLKF`, `Authority=Developer ID Application: ... (6KLGD3LLKF)`, and `flags=...runtime` (Hardened Runtime).
- [ ] Every bundled sidecar (`Contents/MacOS/ward-engine`, `ward-browser-host`, `ward-cli`, `ward-mcp`) verifies with `TeamIdentifier=6KLGD3LLKF` and Hardened Runtime.
- [ ] `spctl --assess --type execute --verbose=4 /Applications/Ward.app` reports `accepted` (`source=Notarized Developer ID`).
- [ ] `xcrun stapler validate Ward_<version>_aarch64.dmg` reports `The validate action worked!`.
- [ ] `Ward.app/Contents/Resources/` contains `com.orthiclabs.ward.vault.json` (and `com.orthiclabs.ward.vault.firefox.json`).
- [ ] `ward-dev` is absent from the shipped `.app` and `.dmg` (enforced by `qa-control-scan`).

### 2.2 Locally Developer-ID-Signed Dev Build (Unblocks Lanes B & J)
Why required: `crates/engine/src/owner.rs` enforces `SigningIdentity::MacTeamId("6KLGD3LLKF")` for broker peers (including `ward-browser-host`), and macOS Keychain/Touch ID requires a stable Developer ID designated requirement rather than ad-hoc (`-`) signatures.

Configuration: `development.targets.mac` (`install.kind: "tauri-devid"`, `assertTeamSignedNested: true`, `verifyBinaries` covering `ward` + all 4 sidecars).

Checklist:
- [ ] Run from a logged-in macOS GUI session (SSH cannot authorise Keychain interaction).
- [ ] Confirm `codesign --verify --strict --deep /Applications/Ward.app` and `codesign --display -r- /Applications/Ward.app` show a stable `6KLGD3LLKF` designated requirement.
- [ ] Execute Lane B (Touch ID) and Lane J (Chrome native messaging) strictly inside an isolated disposable test user/profile; never open or modify a daily vault.

---

## 3. Windows NSIS Release & Signed Dev Builds (`x86_64-pc-windows-msvc`)

### 3.1 Signed NSIS Release Build
Contract: `windows-raw-exe-authenticode-before-nsis-v1` (`right-release.config.json` `targets.win`).

Signing order enforced by `@rightkit/release` (`win-package-recipe.mjs`):
1. Stage sidecars (`ward-engine.exe`, `ward-browser-host.exe`, `ward-cli.exe`, `ward-mcp.exe`) and compile raw `ward.exe`.
2. Authenticode-sign `ward.exe` and all sidecars (`Damned Ventures LLC`) **before** NSIS packaging.
3. Pack NSIS installer (`nsis-in-place-upgrade.nsi` + `nsis-app-hooks.nsh`), signing the embedded uninstaller during `!uninstfinalize`.
4. Verify embedded binary digest matches the pre-package signed `ward.exe`.
5. Authenticode-sign `Ward_<version>_x64-setup.exe`.
6. Produce minisign updater signature `Ward_<version>_x64-setup.exe.sig` via OS credential provider (`29395F9FF466261D`).

Verification checklist (isolated disposable Windows user profile on Dell):
- [ ] `signtool verify /pa /v Ward_<version>_x64-setup.exe` succeeds with signer CN `Damned Ventures LLC` and RFC 3161 timestamp.
- [ ] After install into `%LOCALAPPDATA%\Ward\`, `signtool verify /pa /v` succeeds on `ward.exe`, `ward-engine.exe`, `ward-browser-host.exe`, `ward-cli.exe`, `ward-mcp.exe`, and `uninstall.exe`.
- [ ] Bundled native-host manifest `com.orthiclabs.ward.vault.json` is present in the install resources.
- [ ] Clean in-place upgrade over previous version preserves synthetic vault data; clean uninstall removes binaries and registry uninstall entry without deleting user vault data unless explicitly selected.

### 3.2 Authenticode-Signed Dev Build (Unblocks Lanes C & J)
Configuration: `development.targets.win` (`install.kind: "tauri-authenticode"`, `expectedInstalledPath: "{{localAppData}}/Ward/ward.exe"`, all 4 sidecars verified).

Checklist:
- [ ] Confirm raw `ward.exe` and all 4 sidecars are Authenticode-signed (`Damned Ventures LLC`) before bundling so `crates/engine/src/owner.rs` admits `ward-browser-host.exe`.
- [ ] Run Lane J Chrome & Chromium Edge explicit-fill and refusal matrix inside disposable browser profiles only.

### 3.3 Deferred Windows 11 Passkey MSIX Topology (Decision 8)
- `IPluginAuthenticator` requires Windows 11 24H2/25H2 `>= 10.0.26100.6725` and signed MSIX package identity.
- Do not wire MSIX signing in `right-release.config.json` until Adrian confirms Sparse MSIX (`windows.identity` alongside NSIS) vs. full MSIX and Lane C verifies the Dell's exact Windows 11 build number.

---

## 4. iOS TestFlight Archive (`Ward-iOS` + `WardAutoFill-iOS`)

Prerequisites (Adrian):
- Xcode signed in to Team `6KLGD3LLKF` on Mac.
- Provisioned identifiers in Apple Developer Portal: `com.orthiclabs.ward`, `com.orthiclabs.ward.autofill`, App Group `group.com.orthiclabs.ward`, shared Keychain group `6KLGD3LLKF.com.orthiclabs.ward.shared`, AutoFill Credential Provider capability enabled on both targets.
- App Store Connect app record created for `com.orthiclabs.ward` and API key available for upload.

Archive & verification checklist (after Lane E builds `apple/Artifacts/WardFFI.xcframework`):
- [ ] `TestTheAppleIdentifiersAgree` (`qa-checks`) passes on the commit being archived.
- [ ] `apple/Artifacts/WardFFI.xcframework` built from the exact pinned commit (`crates/apple-ffi`, `aarch64-apple-ios` + `aarch64-apple-ios-sim` slices) and verified to export required `rkvp_*` ABI symbols; never committed to Git.
- [ ] `xcodegen generate` in `apple/` succeeds cleanly with zero local SwiftPM path overrides (`apple/Package.swift` and `apple/Package.resolved` strictly remote-pinned).
- [ ] Archive scheme `Ward-iOS` (`Release` configuration, `DEVELOPMENT_TEAM=6KLGD3LLKF`, automatic signing) embeds `WardAutoFill-iOS.appex` with matching `CFBundleShortVersionString` and `CFBundleVersion` (`YYYYMMDDNN`).
- [ ] Verify entitlements in exported `.ipa`: both app and `.appex` carry `com.apple.developer.authentication-services.autofill-credential-provider = true`, `group.com.orthiclabs.ward`, and `$(AppIdentifierPrefix)com.orthiclabs.ward.shared`.
- [ ] Confirm `WardAutoFill-iOS` remains strictly read-only over the App Group store (Locked Decision 6; passkey creation hands off to `Ward`).
- [ ] Upload to TestFlight (internal beta group first) only upon explicit owner approval.

---

## 5. Signed Auto-Update, Tampered-Update Refusal & Rollback

Update channel:
- Feed URL: `https://api.orthiclabs.com/v1/apps/ward/releases/latest.json?platform={{target}}`
- R2 buckets (`r2-rightapps`): `rightapps-downloads` (`patch` tier public installers/patches) and `rightapps-updates` (`update` tier), with immutable archives under `ward/installers/{mac,windows}/versions/<version>/`.
- Minisign public key pinned in both `src-tauri/tauri.conf.json` and `right-release.config.json`: key ID `29395F9FF466261D`.

### 5.1 Verification Matrix (Mac & Windows on Disposable Test Profiles)
Record OS, device, starting version (`N`), target version (`N+1`), commit SHA, and pass/fail/not-run for every row:

| Drill | Procedure | Expected Outcome |
|---|---|---|
| **Valid signed update** | Install signed release `N` on disposable profile with synthetic vault. Serve signed manifest + artifact `N+1` signed by key `29395F9FF466261D`. Trigger update check and install. | Signature verifies; app updates in place to `N+1`; synthetic vault unlocks cleanly with identical item counts and no data loss. |
| **Tampered payload refusal** | Flip 1 byte in served `Ward.app.tar.gz` (Mac) or `Ward_<v>_x64-setup.exe` (Windows) while keeping original `.sig`. Trigger update. | Tauri updater rejects signature verification **before** executing or replacing the installed binary; version `N` remains intact and functional. |
| **Tampered / wrong-key signature refusal** | Serve valid artifact `N+1` with a truncated `.sig` or a `.sig` produced by an unrelated minisign key. Trigger update. | Updater fails closed with signature mismatch; version `N` remains intact. |
| **Downgrade refusal (feed)** | Attempt to serve manifest with version `< N` or publish older version to `r2-rightapps`. | Client updater ignores older versions; `r2-publication.mjs` (`checkVersion`) refuses replacing a newer live version. |
| **Manual rollback** | Follow `docs/runbooks/ROLLBACK.md`: freeze app/broker, take sealed backup (`vault.backup.run` + `vault.backup.drill`), reinstall pinned signed installer from immutable `ward/installers/{mac,windows}/versions/<N>/` archive, verify synthetic vault unlock and counts. | Prior signed build `N` installs cleanly; synthetic vault opens or restores cleanly per `ROLLBACK.md` format compatibility checks. |

---

## 6. Chromium MV3 Extension Package (Chrome 121+ & Chromium Edge)

Scope (Locked Decision 3): **explicit gesture-driven fill only** (`@rightkit/vault-extension-core` `0.3.2`, `capture: false`, zero page-load content scripts, zero remote code, zero extension storage, zero alarms/polling).

### 6.1 Unpacked Build for Signed-Dev Testing (Lane J)
- [ ] Build from clean `extension/`: `pnpm --dir extension install --frozen-lockfile && pnpm --dir extension run build` (runs `tsc -p tsconfig.build.json && node scripts/build.mjs`).
- [ ] Run static policy & refusal gate: `node qa-e2e/extension/run.ts` (passes `extension-policy`, CSP, permission allowlist `activeTab`/`scripting`/`nativeMessaging`/`webNavigation`, native-host manifest ID match).
- [ ] Verify `extension/scripts/check-dist.sh` exits `0` and `extension/dist/manifest.json` carries `"key"` whose SHA-256 maps to `becijghjkckiomdffkbplnnojembaceh`, matching `allowed_origins` in `extension/native-host-manifests/com.orthiclabs.ward.vault.json`.
- [ ] Load `extension/dist/` unpacked in a disposable Chrome/Edge profile paired with Lane G's signed dev build (`6KLGD3LLKF` on Mac / `Damned Ventures LLC` on Windows) and complete Lane J's fill + refusal matrix.

### 6.2 Chrome Web Store Submission Package Checklist
- [ ] Zip **only** the contents of `extension/dist/` (root of zip contains `manifest.json`, `background.js`, `popup.html`, `popup.js`, `popup.css`, `content.js`, `icon{16,24,32,48,128}.png`, and vendored core modules — no `.map` files, no `node_modules/`, no source `.ts`).
- [ ] Confirm `extension/manifest.json` `"key"` ownership: Chrome Web Store strips/validates `"key"` on upload — ensure the store item's private signing key matches the public key committed in `manifest.json` (producing ID `becijghjkckiomdffkbplnnojembaceh`), **or** if Chrome Web Store assigns a new store ID on first upload, update `extension/manifest.json` `"key"` and `extension/native-host-manifests/com.orthiclabs.ward.vault.json` `allowed_origins` together in a single commit before releasing desktop builds that bundle the manifest.
- [ ] Verify permission justifications for Store review: `activeTab`, `scripting`, `nativeMessaging`, `webNavigation` (top-document identity check on demand; zero host permissions, zero `<all_urls>`).
- [ ] Record SHA-256 of the uploaded `.zip` alongside the release record. Store upload requires explicit owner approval.

---

## 7. Signing Handover Checklist (Owner-Controlled Actions)

Before running the first live signed release or TestFlight upload, Adrian confirms:
1. **macOS:** Aqua GUI session unlocked with `Developer ID Application` (`6KLGD3LLKF`) and `notarytool` profile `apple-dev-notary`.
2. **Windows:** Dell signing session active with Authenticode certificate (`Damned Ventures LLC`) and RFC 3161 timestamp server reachable.
3. **Updater Key:** Minisign private key for `29395F9FF466261D` loaded in the OS credential provider (`rightsuite-updater-key`).
4. **R2 / Release API:** Credentials for `r2-rightapps` / `api.orthiclabs.com` release registration available to `right-release publish-update` (only when Adrian explicitly approves publishing).
5. **Apple iOS:** Xcode signed into `6KLGD3LLKF`, bundle/group/keychain IDs provisioned, App Store Connect access ready.
6. **Decision 8 Calls:** Sign-off on (a) Sparse MSIX alongside NSIS vs. full MSIX for Windows 11 passkeys, and (b) freezing Android `applicationId = "com.orthiclabs.ward"` with `namespace = "com.orthiclabs.ward.android"` prior to first Google Play upload.
