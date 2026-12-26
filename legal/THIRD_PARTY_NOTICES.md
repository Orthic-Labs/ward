# Ward Third-Party Notices

Build provenance: Ward 0.1.2, effective 2026-12-26.
inputs: pnpm-lock.yaml sha256 9d6519cef88cf40615a7ed509c880ed6b55938097aadaa31eaf7cca8d04cb5f9; Cargo.lock sha256 fe9b758325f7bfc3ccba358a6005c318d5408a5975dccb5c1288f1e7ecad6d33; legal/THIRD_PARTY_NPM_LICENSES.html sha256 0b62bbf853df83435ca9a4071bcec8344c27ef003684356948b96a7c7ee4e541.
generated-by=@rightkit/legal legal-snapshot from legal/NOTICES.template.md

Ward includes third-party software that stays under its own licences. This notice does not reduce any permission those licences grant.

## npm packages

The production npm packages bundled into the Ward interface, with their licence texts, are in the appendix THIRD_PARTY_NPM_LICENSES.html (sha256 above). RightKit packages (`@rightkit/*`, https://github.com/Orthic-Labs/rightkit) are licensed MIT OR Apache-2.0, are used here under Apache-2.0 and are not listed there.

## Rust crates

The Rust crates linked into the Ward program are exactly those locked by Cargo.lock (sha256 above); each crate's licence is declared in its manifest on crates.io.
