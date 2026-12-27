# Ward Third-Party Notices

Build provenance: Ward 0.1.2, effective 2026-12-26.
inputs: pnpm-lock.yaml sha256 0182e394b438499cd78f363ad20ff25799a7d6f7e95fb1ad307d40c17fb1f843; Cargo.lock sha256 1d2d36aebf2dbe8d29cb888fd2d0402b6c59dbf35e14e939fb355ca4afa67f8f; legal/THIRD_PARTY_NPM_LICENSES.html sha256 1181f787a3eb9ab28032890a67e83a284ef80caba04132bd2249ce4e675106c4.
generated-by=@rightkit/legal legal-snapshot from legal/NOTICES.template.md

Ward includes third-party software that stays under its own licences. This notice does not reduce any permission those licences grant.

## npm packages

The production npm packages bundled into the Ward interface, with their licence texts, are in the appendix THIRD_PARTY_NPM_LICENSES.html (sha256 above). RightKit packages (`@rightkit/*`, https://github.com/Orthic-Labs/rightkit) are licensed MIT OR Apache-2.0, are used here under Apache-2.0 and are not listed there.

## Rust crates

The Rust crates linked into the Ward program are exactly those locked by Cargo.lock (sha256 above); each crate's licence is declared in its manifest on crates.io.
