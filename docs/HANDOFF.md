# Ward: where it stands

Updated 2026-12-27. Scope: `docs/WARD-FINAL-SHAPE.md` and `docs/plans/2026-12-11-competitive/REGISTER.md`.

- **Name & Licence:** Permanently renamed from RightPass to **Ward** across bundle IDs (`com.orthiclabs.ward`, `com.orthiclabs.ward-dev`, `com.orthiclabs.ward.vault`), crates, binaries (`ward`, `ward-cli`, `ward-engine`, `ward-mcp`, `ward-browser-host`, `ward-broker`, `ward-passkey-provider`, `ward-dev`), namespaces, manifests, and public docs. Licenced under **Apache-2.0** (Rotten Hand LLC d/b/a Orthic Labs).
- **App:** `main` is 0.1.2 (unreleased; test/synthetic vaults only). Nothing is released without Adrian's explicit approval.
- **Vault engineering & RightKit pins:**
  - Merged restricted non-disclosing CLI (`ward-cli status`/`lock`/`generate`/`completions` only), Gate frontend QA binding, Tauri-only macOS app, gesture-only MV3 extension (`@rightkit/vault-extension-core 0.3.2`), final-shape spec (`docs/WARD-FINAL-SHAPE.md`), crisp 16 px Brow icon, updated README + 8 translations, and J-008/J-009 backup/restore journeys.
  - Adopted published RightKit crates & Swift tag: `@rightkit/release 0.6.120-rc.54` (`Orthic-Labs/ward` registered), `rightkit-vault-native-host 0.2.0`, `rightkit-vault-mcp 0.3.0`, `rightkit-password-vault 0.3.6` (via engine), `rightkit-vault-sync 0.1.9` (via engine), `rightkit-vault-provider 0.1.2`, `rightkit-vault-provider-ffi 0.2.0` (ABI 5), `rightkit-vault-engine 0.4.0` (with `record-store` opt-in), and `RightKitSwift 0.14.0` in `apple/Package.swift`.
- **Vault data:** Use only synthetic/test entries until the independent cryptography review is done.
  Adrian, 22 December 2026: "for ward, we can allow synthetic data since my live passwords shouldn't be exposted. as a very strict exception". It covers Ward only; every other app tests with real data.

## Needs a person, device, or follow-up

- **Apple XCFramework & device proof:** Build `Artifacts/WardFFI.xcframework` against `rightkit-vault-provider-ffi 0.2.0` + `RightKitSwift 0.14.0`, and prove `VaultCopyFFI.indexedPasswordCandidates` inside a verified session on real Apple devices before relying on it.
- **Web WASM QA (`qa-web`):** Requires `wasm-bindgen-cli` installed locally (or run on CI) to build and verify the web vault bundle.
- **Cryptography:** An independent specialist's review (`docs/security-review`).
- **Devices & Stores:** iPhone, Android phone, a security key, Windows 11 passkeys with a signed MSIX; Chrome Web Store, Firefox Add-ons, Google Play.
- **Adrian's decisions:** Security contact; approver for advisory RUSTSEC-2024-0429; Apple/Android/Linux signing identities; release channel (GitHub vs R2).
- **Accessibility:** A pass with VoiceOver and Narrator by a person.
