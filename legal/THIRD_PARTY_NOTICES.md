# Ward Third-Party Notices

Build provenance: Ward 0.1.2, effective 2026-12-26.
inputs: pnpm-lock.yaml sha256 e1c55084891b4f63313b8f3cb33d96fa40ce6a09a9323752a1d615e81764c1d9; Cargo.lock sha256 90c18d1c5ca935dafd33b790b10f8e07ccfb58118cd79858c906abb267aa7309; legal/THIRD_PARTY_NPM_LICENSES.html sha256 71e03c56813bfc6e56d26f86f574a55071aac33cdfd7a5dfa567780a88a148f0.
generated-by=@rightkit/legal legal-snapshot from legal/NOTICES.template.md

Ward includes third-party software that stays under its own licences. This notice does not reduce any permission those licences grant.

## npm packages

The production npm packages bundled into the Ward interface, with their licence texts, are in the appendix THIRD_PARTY_NPM_LICENSES.html (sha256 above). RightKit packages (`@rightkit/*`, https://github.com/Orthic-Labs/rightkit) are licensed MIT OR Apache-2.0, are used here under Apache-2.0 and are not listed there.

## Rust crates

The Rust crates linked into the Ward program are exactly those locked by Cargo.lock (sha256 above); each crate's licence is declared in its manifest on crates.io.
