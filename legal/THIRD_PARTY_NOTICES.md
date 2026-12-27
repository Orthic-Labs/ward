# Ward Third-Party Notices

Build provenance: Ward 0.1.2, effective 2026-12-26.
inputs: pnpm-lock.yaml sha256 5137bbad33d8024df4eedb75b4730c4943d69fd00951786d700860b231d8e434; Cargo.lock sha256 70c9e739d221b92c4216d520c28fba9c6944ee244334e88a592b121036719e0f; legal/THIRD_PARTY_NPM_LICENSES.html sha256 0fe3d78c0b5f25fa536b603d337c97fc72101a9adc714857df7c7564fe613917.
generated-by=@rightkit/legal legal-snapshot from legal/NOTICES.template.md

Ward includes third-party software that stays under its own licences. This notice does not reduce any permission those licences grant.

## npm packages

The production npm packages bundled into the Ward interface, with their licence texts, are in the appendix THIRD_PARTY_NPM_LICENSES.html (sha256 above). RightKit packages (`@rightkit/*`, https://github.com/Orthic-Labs/rightkit) are licensed MIT OR Apache-2.0, are used here under Apache-2.0 and are not listed there.

## Rust crates

The Rust crates linked into the Ward program are exactly those locked by Cargo.lock (sha256 above); each crate's licence is declared in its manifest on crates.io.
