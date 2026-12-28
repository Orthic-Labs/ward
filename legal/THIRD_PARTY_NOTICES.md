# Ward Third-Party Notices

Build provenance: Ward 0.1.2, effective 2026-12-26.
inputs: pnpm-lock.yaml sha256 48d458f3660fa91288d92604c1de536492578e86d5917fb2f2ec4f14881629f4; Cargo.lock sha256 0d2f983e26319b3956d8b237bc51cf1eda287c2509b257d4bde6aa498c8c5c90; legal/THIRD_PARTY_NPM_LICENSES.html sha256 0b62bbf853df83435ca9a4071bcec8344c27ef003684356948b96a7c7ee4e541.
generated-by=@rightkit/legal legal-snapshot from legal/NOTICES.template.md

Ward includes third-party software that stays under its own licences. This notice does not reduce any permission those licences grant.

## npm packages

The production npm packages bundled into the Ward interface, with their licence texts, are in the appendix THIRD_PARTY_NPM_LICENSES.html (sha256 above). RightKit packages (`@rightkit/*`, https://github.com/Orthic-Labs/rightkit) are licensed MIT OR Apache-2.0, are used here under Apache-2.0 and are not listed there.

## Rust crates

The Rust crates linked into the Ward program are exactly those locked by Cargo.lock (sha256 above); each crate's licence is declared in its manifest on crates.io.
