# Ward Third-Party Notices

Build provenance: Ward 0.1.2, effective 2026-12-26.
inputs: pnpm-lock.yaml sha256 e1c55084891b4f63313b8f3cb33d96fa40ce6a09a9323752a1d615e81764c1d9; Cargo.lock sha256 1d2d36aebf2dbe8d29cb888fd2d0402b6c59dbf35e14e939fb355ca4afa67f8f; legal/THIRD_PARTY_NPM_LICENSES.html sha256 71e03c56813bfc6e56d26f86f574a55071aac33cdfd7a5dfa567780a88a148f0.
generated-by=@rightkit/legal legal-snapshot from legal/NOTICES.template.md

Ward includes third-party software that stays under its own licences. This notice does not reduce any permission those licences grant.

## npm packages

The production npm packages bundled into the Ward interface, with their licence texts, are in the appendix THIRD_PARTY_NPM_LICENSES.html (sha256 above). RightKit packages (`@rightkit/*`, https://github.com/Orthic-Labs/rightkit) are licensed MIT OR Apache-2.0, are used here under Apache-2.0 and are not listed there.

## Rust crates

The Rust crates linked into the Ward program are exactly those locked by Cargo.lock (sha256 above); each crate's licence is declared in its manifest on crates.io.
