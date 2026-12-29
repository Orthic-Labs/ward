# Ward Security Review Packet

**Status (28 December 2026):** Prepared from pinned source for an independent outside cryptography and security specialist. No independent review has occurred yet, and nothing in this packet certifies the product. **The storage and key formats remain explicitly unfrozen until this outside review completes and its four mandatory pre-freeze decisions are settled.**

No Rust builds, compilations, or test runs were executed to produce this packet; verification in this lane is source-and-lockfile inspection only, while builds and Gate checks are serialized separately on primary checkouts. Every statement cites pinned source files, published package versions, or lockfile records so a reviewer can verify each claim independently.

**Note, 29 December.** Citations below (file and line) name the versions at `9a72746`. The versions Ward pins now are listed in [WHAT-SHIPS.md](WHAT-SHIPS.md); the cited lines were not all re-read at them.

## 1. Pinned Identity, Licence, and Baseline Versions

* **Product & repository:** Ward — `https://github.com/Orthic-Labs/ward` (formerly named RightPass prior to the December 2026 rename).
* **Licence:** Apache License, Version 2.0 (`LICENSE`, `NOTICE`, `legal/LICENSE.md`, `legal/legal-manifest.json` `ward-2026-12-26-v3`, `SECURITY.md`). Copyright 2026 Rotten Hand LLC d/b/a Orthic Labs.
* **Shared library repository:** RightKit (`https://github.com/bogusyogi/rightkit`, mirrored for SwiftPM tags at `https://github.com/Orthic-Labs/rightkit`), licensed `MIT OR Apache-2.0` and consumed by Ward under Apache-2.0.
* **Ward baseline commit:** `9a727460b963d0f93dd7b35cf6de1cba63d985fe` (`main @ 9a72746`, 28 December 2026); RightKit sync server/worker baseline: `main @ 24877c619a` (`24877c619ab0e4eb70b636ed0838f34822514819`).
* **Canonical product specification:** `docs/WARD-FINAL-SHAPE.md` (25 December 2026).

### Published RightKit Vault Packages Pinned at `9a72746`

| Component | Package / Crate | Pinned Version | Notes |
|---|---|---|---|
| Core vault, KDF, AEAD, SQLite record store, chooser index | `rightkit-password-vault` | `0.3.7` | Published on crates.io (`MIT OR Apache-2.0`); native SQLite record store is the sole default storage backend (`WARD_DEV_NATIVE_RECORD_STORE` removed); ships `kat.rs` |
| Desktop engine assembly & local services | `rightkit-vault-engine` | `0.5.1` | Feature `assembly` (enables native SQLite record store as the sole default; `WARD_DEV_NATIVE_RECORD_STORE` removed) |
| Sync protocol client, recovery, roster, candidate authority | `rightkit-vault-sync` | `0.2.1` | Wire contract `rightkit-sync-v2/1`; ships `kat.rs` |
| Shared mobile/desktop provider core | `rightkit-vault-provider` | `0.1.3` | Safe Rust (`#![forbid(unsafe_code)]`) |
| Apple C ABI shim over provider | `rightkit-vault-provider-ffi` | `0.3.1` | C ABI version **6** (`rkvp_abi_version() == 6`) |
| Apple Swift package (Keychain, App Group, provider client) | `RightKitSwift` (`Orthic-Labs/rightkit`) | `0.17.0` | Locked at `56a5df599cf1b445a4626ac4d93137370e7edc1d` in `apple/Package.resolved` |
| WebAssembly vault core (browser client) | `rightkit-vault-wasm` | `0.4.0` | Pinned in `web/wasm/Cargo.toml` |
| Web vault TypeScript controller | `@rightkit/vault-web` | `0.6.2` | Pinned in `web/package.json` |
| Desktop UI controllers & hooks | `@rightkit/vault-ui` | `0.3.0` | Pinned in `package.json` and `web/package.json` |
| MV3 browser extension core (explicit fill only) | `@rightkit/vault-extension-core` | `0.3.2` | Pinned in `extension/package.json` |
| Browser native-messaging host | `rightkit-vault-native-host` | `0.2.0` | Six-method surface (`hello`, `status`, `matches`, `lockdown`, `fill`, `capture`) |
| Portable Rust sync server & Cloudflare Workers Rust WASM host | `rightkit-vault-sync-server` `0.1.0` & `rightkit-vault-sync-worker` `0.1.0` | RightKit `main @ 24877c619a` | `rightkit-vault-sync-server` (`MemorySyncStore`, `SqliteSyncStore`, native `selfhost` HTTP binary) + Cloudflare Workers Rust WASM host (`worker 0.10.0`, D1 `DB_0` + R2 `BLOBS`, WebCrypto Ed25519 with pure-Rust `check_strict_ed25519_inputs` pre-check, migrations `0001..0005.sql` in `crates/rightkit-vault-sync-worker/migrations/`; see `CRYPTO-REVIEW-PACK.md` §3.4) |
| Passkey authenticator core | `rightkit-passkeys` | `0.2.6` | ES256 P-256 authenticator + Windows plugin core |
| Import / sealed export | `rightkit-vault-import` | `0.2.1` | External manager importers + `rightkit-vault-export/1` |
| Vault health & opt-in breach prefix check | `rightkit-vault-health` | `0.2.0` | 5-hex-char SHA-1 k-anonymity prefix only; opt-in |
| Non-disclosing CLI / MCP / agent / SSH / workload (parked for v1) | `rightkit-vault-cli` `0.2.1`, `rightkit-vault-mcp` `0.3.0`, `rightkit-vault-agent` `0.2.1`, `rightkit-vault-connectors` `0.2.0`, `rightkit-vault-ssh` `0.2.0`, `rightkit-vault-workload` `0.1.2` | As listed | Compiled and retained; excluded from v1 feature expansion |

## 2. Contents of This Packet

| File | Primary Reader | Summary |
|---|---|---|
| [`CRYPTO-REVIEW-PACK.md`](CRYPTO-REVIEW-PACK.md) | Outside cryptography specialist | Complete key hierarchy, SQLite per-revision record store (sole default), separately keyed encrypted chooser index, exact verified AAD tuples, OS key release, recovery design, `rightkit-sync-v2/1` trust model and server-visible metadata over the portable Rust sync server and Cloudflare Workers Rust WASM host, `§4` KAT vector anchor table (`KAT-01..KAT-08` shipped in `0.3.7`/`0.2.0`), and the **four mandatory pre-freeze yes/no specialist decisions**. |
| [`THREAT-MODEL.md`](THREAT-MODEL.md) | Specialist, engineers, and users | Protected assets, `WARD-FINAL-SHAPE.md` §3 security requirements and threat boundaries, the four principal identities (human owner, scoped local agent, scoped remote agent, unattended workload), user-owned Cloudflare sync boundaries, explicit-fill-only MV3 extension boundary, and honest web-client supply-chain disclosure. |
| [`DEPENDENCY-LICENCES.md`](DEPENDENCY-LICENCES.md) | Specialist, owner, and compliance gate | Apache-2.0 licence resolution, live dependency and licence tallies across `Cargo.lock` (700 entries), `web/wasm/Cargo.lock` (77 entries), root/web/extension `package.json` & `pnpm-lock.yaml`, and `apple/Package.resolved`, notable MPL-2.0 / multi-licence crates, and open advisory exceptions from `.rightkit/advisory-exceptions.json`. |

Related operational runbooks live in `../runbooks/`:

* `../runbooks/RESTORE-DRILL.md` — sealed backup export, in-memory drill, and clean-slot restore procedure (`J-008`).
* `../runbooks/ROLLBACK.md` — rollback behavior and constraints across vault formats, device records, sync checkpoints, and app builds.
* `../WORKLOAD_BROKER.md` — unattended workload broker design and protocol surface (parked for v1).

## 3. Scope and Specialist Review Checklist

Public release and format freeze require completion of the following review items:

1. **Key hierarchy and KDF policy (`CRYPTO-REVIEW-PACK.md` §1, §6):** Validate Argon2id + Secret Key HKDF-SHA-256 (`AUK`), KDF parameter bounds (`MIN_MEMORY_KIB = 19 MiB`) and whether KDF parameters must be authenticated in header AAD, key separation, and key rotation/revocation semantics.
2. **Storage layout and exact AAD bindings (`CRYPTO-REVIEW-PACK.md` §2):** Validate the SQLite per-revision container (`vault/record_store.rs`), optimistic generation checks, separately keyed SQLCipher chooser index (`vault/chooser_index.rs`), and every `Aad` / `RevAad` / `Enc` / STREAM AAD tuple.
3. **Four mandatory pre-freeze yes/no decisions (`CRYPTO-REVIEW-PACK.md` §5):** Provide explicit **Yes / No** determinations with rationale for:
   1. Password Unicode normalization policy across entry and export/restore.
   2. Standardized hybrid wrapping profile for transferable enrollment, collection, and share keys.
   3. Binding full attachment identity and context (account, collection, item, revision) to each encrypted STREAM chunk's AAD.
   4. Versioned item payload padding bucket policy and quota/traffic impact.
4. **Known-Answer Test (KAT) verification (`CRYPTO-REVIEW-PACK.md` §4):** Verify the committed cross-target (`native` + `wasm32-unknown-unknown`) KAT vectors in the `§4` anchor table (`KAT-01..KAT-08` shipped in `rightkit-password-vault 0.3.7` and `rightkit-vault-sync 0.2.0`, plus `KAT-09` follow-up).
5. **Sync, enrollment, and recovery protocols (`CRYPTO-REVIEW-PACK.md` §3; `THREAT-MODEL.md` §2–§4):** Verify `rightkit-sync-v2/1` signed roster/log/checkpoint invariants, recovery code verifier and recovery-device derivation, pairing transcript binding, and protocol metadata disclosures.
6. **OS key custody and provider boundaries (`CRYPTO-REVIEW-PACK.md` §3.2; `THREAT-MODEL.md` §5–§6):** Verify macOS Secure Enclave (`secure-enclave`), Windows Hello (`windows-hello`, `LESS_PROTECTED` disclosure), iOS Keychain + read-only `WardAutoFill-iOS` extension boundary, explicit-fill-only MV3 extension controls, and web-client delivery risks.

### Out of Scope for This Packet

* Auditing third-party cryptographic primitive crate implementations (`argon2`, `chacha20poly1305`, `aead-stream`, `ed25519-dalek`, `x25519-dalek`, `hkdf`, `sha2`, `p256`, `sqlcipher`). Locked versions are inventoried in `DEPENDENCY-LICENCES.md`.
* Running `cargo test`, `cargo deny check`, `cargo audit`, or signed hardware QA journeys (all builds/tests are executed separately through canonical Gate runs on primary checkouts).
* Linux desktop (explicitly unsupported for v1) and parked v1 surfaces (Android feature work, MCP agent server, workload broker, Firefox, browser passive capture, SSH, sharing, travel mode).

## 4. Vulnerability Disclosure Policy (`SECURITY.md`)

Ward's repository disclosure policy is published in [`SECURITY.md`](../../SECURITY.md):

* **Private reporting contact:** `hello@orthiclabs.com`.
* **Reporting rules:** Do not publish exploitable details, credentials, or vault data in public GitHub issues or pull requests. Reports should include the pinned commit SHA, reproduction steps using synthetic data only, expected behavior, and observed behavior.
* **Supported versions & pre-release notice:** Ward is pre-release; fixes target `main`. Until the outside cryptography review is complete and a release is explicitly announced, Ward must be used with synthetic data only.
* **Licence & warranty:** Ward is distributed under Apache License 2.0 without warranty.

## 5. Compromised Signing-Key Incident and Revocation Runbook

This runbook governs response to a suspected or confirmed compromise of any Ward release or distribution signing credential.

### 5.1 Covered Signing Credentials

| Credential | Scope | Holder / Authority |
|---|---|---|
| Apple Developer ID Application & Installer (`6KLGD3LLKF`) + Apple notarisation credentials | macOS app bundles, DMGs, and `ward-engine` peer-policy verification (`crates/engine/src/owner.rs`) | Owner (Apple Developer Program / Aqua signing session) |
| Apple Distribution / iOS provisioning (`6KLGD3LLKF`) | `com.orthiclabs.ward` and `com.orthiclabs.ward.autofill` TestFlight / App Store binaries | Owner (App Store Connect) |
| Windows Authenticode code-signing certificate (`"Damned Ventures LLC"`) | Windows NSIS/MSIX installers, executables, and `ward-engine` Windows peer-policy verification | Owner (Windows signing store / HSM) |
| Tauri updater signing key | Signed update manifests and delta/archive signatures served from Orthic's update channel (`r2-rightapps` / `api.orthiclabs.com`) | Owner (offline release signing key) |
| Browser extension store / package signing key | Chromium MV3 extension (`extension/manifest.json` public key) | Owner (Chrome Web Store / Edge Add-ons) |
| Package registry / Git signing credentials | crates.io, npm (`@rightkit/*`), GitHub release tags | Owner (2FA / scoped tokens) |

### 5.2 Cryptographic Impact Boundary (Honest Assessment)

* **What a compromised release signing key does NOT give an attacker:** Release signing keys have zero mathematical relationship to any user's password, Secret Key (`RK1-`), Account Root Key, recovery code, or user-owned Cloudflare sync deployment. Possession of a release signing key alone cannot decrypt an existing local vault, `.rkbackup`, or synced ciphertext.
* **What a compromised release signing key DOES allow:** An attacker could sign a modified Ward binary, updater payload, or local peer executable (`ward-cli` / `ward-browser-host`) that passes OS signature verification or `suite_peer_policy()`. If a user installs and unlocks a hostile signed binary, that binary can read unlocked secrets in memory.

### 5.3 Incident Response Sequence

1. **Contain immediately (target < 1 hour):**
   * Freeze the Orthic update feed (`api.orthiclabs.com` / `r2-rightapps`) so no auto-updater serves new manifests or binaries.
   * Preserve forensic copies (read-only) of current update manifests, R2 bucket listings, CI logs, and recent release artifacts with their SHA-256 digests before modifying anything.
   * Suspend automated release workflows and revoke compromised API tokens (GitHub, crates.io, npm, Cloudflare R2).
2. **Revoke compromised signing credentials (target < 4 hours):**
   * **macOS:** Revoke the compromised Developer ID certificate in the Apple Developer Portal and request Apple revocation/rejection of any unauthorized notarised tickets (triggers macOS Gatekeeper/OCSP revocation).
   * **Windows:** Contact the Certificate Authority to revoke the Authenticode certificate with a revocation timestamp preceding the earliest suspected compromise window (invalidating non-timestamped and post-compromise timestamped binaries).
   * **Tauri Updater:** Remove the compromised public key from `tauri.conf.json` / updater config on `main`; never reuse the key.
   * **Extension / Store:** Halt Chrome Web Store / Edge / App Store releases and rotate publishing credentials; if the MV3 private key is exposed, publish an advisory and migrate to a new extension ID with updated native-host allowlists.
3. **Audit release integrity and pinpoint exposure window:**
   * Re-run clean-environment reproducible builds against the last known-good signed Git tag and compare SHA-256 digests against every distributed installer, update archive, and `build-manifest.json`.
   * Enumerate every affected version, platform, and time window. Confirm whether any unauthorized binary was ever hosted on Orthic servers or third-party mirrors.
4. **Notify users publicly and transparently (target < 24 hours of confirmation):**
   * Publish a **GitHub Security Advisory** on `Orthic-Labs/ward` (and CVE if warranted), a prominent notice on `ward.orthiclabs.com`, and a signed statement in the repository `README` / release notes.
   * State plainly: (a) which signing key and versions/dates are affected, (b) exact SHA-256 hashes of known-good vs. suspected artifacts, (c) that uncompromised local/synced vaults remain cryptographically intact if no unauthorized build was executed, and (d) exact steps for affected users (verify installed binary hash, uninstall suspected build, install newly signed build from the new trust root, and rotate credentials stored in the vault if an unauthorized build was ever unlocked).
5. **Rotate keys, update peer policy, and re-ship:**
   * Provision replacement signing credentials under fresh hardware custody.
   * Update `rightkit_daemon::suite_peer_policy()` (if the macOS Team ID or Windows Common Name changes) and the Tauri updater public key in `src-tauri/tauri.conf.json`.
   * Cut a clean signed release from a verified commit, publish full SHA-256 checksums, reproducible-build recipes, and SBOM/provenance attestations, and require manual re-download if the updater trust root itself was rotated.
6. **Post-incident closure:**
   * Record root cause, timeline, revocation confirmations, and preventive controls in a public post-mortem under `docs/security-review/`.

## 6. Closed vs. Remaining Pre-Launch Items

### Closed Since the December 2026 Draft

* **Licence alignment:** Resolved. Ward is licensed under **Apache-2.0** (`LICENSE`, `NOTICE`, `legal/LICENSE.md`, `legal/legal-manifest.json`, `SECURITY.md`). RightKit crates and packages are `MIT OR Apache-2.0`.
* **Disclosure policy:** Resolved. `SECURITY.md` is committed with private contact `hello@orthiclabs.com`.
* **Compromised-signing-key runbook:** Drafted in §5 above.
* **Lockfile pin alignment:** Root `Cargo.lock` and `web/wasm/Cargo.lock` both align on the exact published RightKit crate versions pinned at Ward `main @ 9a72746` (`rightkit-password-vault 0.3.7`, `rightkit-vault-engine 0.5.1`, `rightkit-vault-sync 0.2.0`, `rightkit-vault-provider 0.1.3`, `rightkit-vault-provider-ffi 0.3.1`, `rightkit-vault-wasm 0.3.2`, `rightkit-vault-workload 0.1.2`, `rightkit-passkeys 0.2.6`, `@rightkit/vault-web 0.5.1`, `RightKitSwift 0.16.0`).
* **Native SQLite storage default:** Resolved. The native SQLite per-revision record store is now the sole default storage backend (`rightkit-vault-engine 0.5.1` `assembly`; `WARD_DEV_NATIVE_RECORD_STORE` removed).
* **Portable Rust sync server & Cloudflare Workers Rust WASM host:** Resolved at RightKit `main @ 24877c619a`. The retired TypeScript sync carrier has been removed and replaced by `rightkit-vault-sync-server` (`MemorySyncStore`, `SqliteSyncStore`, native `selfhost` HTTP binary) and `rightkit-vault-sync-worker` (`worker 0.10.0`, D1 `DB_0` + R2 `BLOBS`, WebCrypto Ed25519 with pure-Rust `check_strict_ed25519_inputs` pre-check, migrations `0001..0005.sql` in `crates/rightkit-vault-sync-worker/migrations/`).
* **Native-host method surface documentation:** `rightkit-vault-native-host 0.2.0` `lib.rs` accurately documents all six handled methods (`hello`, `status`, `matches`, `lockdown`, `fill`, `capture`).

### Open Items Blocking Format Freeze or Public Release

1. **Outside specialist engagement and sign-off:** Engage an independent cryptography specialist with this packet and obtain explicit yes/no answers to the four mandatory pre-freeze decisions (`CRYPTO-REVIEW-PACK.md` §5).
2. **Cross-target KAT verification (`CRYPTO-REVIEW-PACK.md` §4):** `KAT-01..KAT-08` are shipped in `rightkit-password-vault 0.3.7` and `rightkit-vault-sync 0.2.0` (aligned across root `Cargo.lock` and `web/wasm/Cargo.lock`); complete WASM Gate execution and add the `KAT-09` fixed-nonce static digest vector.
3. **Advisory exception review (`DEPENDENCY-LICENCES.md` §5):** `.rightkit/advisory-exceptions.json` (`RUSTSEC-2024-0429` on Linux-only `glib 0.18.5`) has `reviewBy: 2026-12-04` and needs renewal or upstream upgrade before release.
4. **Minor RightKit doc comment:** `rightkit-vault-sync 0.2.0` `src/driver/backup.rs:9` still says `vault.backup.drill` "writes nothing", whereas `driver/backup.rs` (`drilled` -> `save_record`) updates `last_drill_at` in the backup record file (`<vault>.rkpv.backup`).
5. **Hardware & gate qualification:** Run canonical Gate (`cargo deny check`, `cargo audit`, unit/contract/journey suites) and physical device qualification across macOS, Windows, iOS, web, and Chrome/Edge before public release.
