# RightPass Third-Party Notices

Build provenance: RightPass 0.1.0, effective 2026-10-24.
inputs: pnpm-lock.yaml sha256 51e91db3048753baf3508882a61903dcb00460653ac782233ebb564f1393f5ae; Cargo.lock sha256 b3b8d9de39b39e81d0bc097f33107540ad0f31f6efcf1e4a577b1386d75c3666; legal/THIRD_PARTY_NPM_LICENSES.html sha256 1bdd1ffa0a81c8de3252e61ff3965c1fef7a5736cc40ec5479a89e1ca4f01dd8.
generated-by=@rightkit/legal legal-snapshot from legal/NOTICES.template.md

RightPass includes third-party software that stays under its own licences. This notice does not reduce any permission those licences grant.

## npm packages

The production npm packages bundled into the RightPass interface, with their licence texts, are in the appendix THIRD_PARTY_NPM_LICENSES.html (sha256 above). RightKit packages (`@rightkit/*`) are Damned Ventures LLC software under the Right Suite licence documents and are not listed there.

## Rust crates

The Rust crates linked into the RightPass program are exactly those locked by Cargo.lock (sha256 above); each crate's licence is declared in its manifest on crates.io.
