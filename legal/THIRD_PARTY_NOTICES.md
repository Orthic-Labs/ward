# RightPass Third-Party Notices

Build provenance: RightPass 0.1.1, effective 2026-10-24.
inputs: pnpm-lock.yaml sha256 10cc72e53fc641cbac2a2ee1e19bb9b131faab383edf26fa26e8fc6b18974364; Cargo.lock sha256 8a161ecc6818408b5396b89f27984d47ce3de507f0a9eaf84f043993c7935dc4; legal/THIRD_PARTY_NPM_LICENSES.html sha256 1bdd1ffa0a81c8de3252e61ff3965c1fef7a5736cc40ec5479a89e1ca4f01dd8.
generated-by=@rightkit/legal legal-snapshot from legal/NOTICES.template.md

RightPass includes third-party software that stays under its own licences. This notice does not reduce any permission those licences grant.

## npm packages

The production npm packages bundled into the RightPass interface, with their licence texts, are in the appendix THIRD_PARTY_NPM_LICENSES.html (sha256 above). RightKit packages (`@rightkit/*`) are Damned Ventures LLC software under the Right Suite licence documents and are not listed there.

## Rust crates

The Rust crates linked into the RightPass program are exactly those locked by Cargo.lock (sha256 above); each crate's licence is declared in its manifest on crates.io.
