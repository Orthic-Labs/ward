# RightKit source-only Ward import (draft, held)

This is a source-copy review boundary, not an implementation, build, release or activation. The 22 reviewed primary Rust candidates are byte-identical copies from public RightKit commit `68454ca1e3ec2355a1d68340f8d9daab83cb8d5a` (tree `e587b211fbc021210f64c275372c12c1985ec82b`), the frozen ownership inventory revision 1. Original Cargo manifests, tests, assets and both repository licenses are preserved. No history transplant and no root workspace, lock, dependencies, existing app source or CI changes. The imported crates are not added to the Ward workspace or wired into any existing client/provider.

Stage 0 Gate/CI must be restored before qualification. Shared RightKit primitives remain shared, conditional packages remain excluded, and current client/native provider/FFI boundaries and credential/effect authority remain unchanged. Any later integration requires its own dependency compatibility review, appropriately scoped qualification, and explicit approval. Do not merge, release, deploy or activate this draft on the strength of source parity. No data migration or security testing performed.

## Pinned crate tree identities

The tree IDs below bind the original content and file modes; destination tree comparison is required before the draft is accepted as an exact import.

| Candidate | Source tree |
| --- | --- |
| `rightkit-account-client` | `353110ea4e2610e6f1ee71306ba13f5e714a39f0` |
| `rightkit-account-service` | `be9f3087ffb6835e3846ccea0f2e9995949496fe` |
| `rightkit-password-vault` | `e4ab30fd2cd815fcab4dd711e126cf3197d63ec0` |
| `rightkit-vault-agent` | `7fbb19fcf3cfa83231bd936751e6a719c4814d9b` |
| `rightkit-vault-cli` | `b9a970b664d5e21f690954c5c9fd1786a0d44794` |
| `rightkit-vault-connectors` | `7e2197116f74875ecef91af4d9a387a52b7bce26` |
| `rightkit-vault-engine` | `702d26974f227054e5d6ed16f4729c5bcc343fc7` |
| `rightkit-vault-extension-wasm` | `4aeafd5bc02f476e07bdcf0f2827493ff00fabda` |
| `rightkit-vault-health` | `248a969c03a8ee4e36a4b1c1aa1463de6e2c88cc` |
| `rightkit-vault-hostile-server` | `16f84fb08fc126bc4ab024ada4300d286ac3d174` |
| `rightkit-vault-import` | `bd7f20b2f3914bb12673ade1890df0bb4ce7768f` |
| `rightkit-vault-mcp` | `c989b8fc54fcb3f6573052538fb8fb1218dd3a5f` |
| `rightkit-vault-native-host` | `6e271e15cb57286aa100245e846402ea1fe4c28e` |
| `rightkit-vault-provider-ffi` | `17f4a670cd0de91a006fe1e71614e2a55131e305` |
| `rightkit-vault-provider` | `d61223eb28c473ecc505f5d98e71f95c4102492e` |
| `rightkit-vault-ssh` | `1a985f1db2d572fac8cb93499fe7c2a47a1ca26d` |
| `rightkit-vault-sync-server-core` | `981cb6be96eba54b36af76a6e93e18f31b2a01bc` |
| `rightkit-vault-sync-server` | `0fd3ce823d033a6c63de5326126b7d33a02f486e` |
| `rightkit-vault-sync-worker` | `5669224a9e5e9b2dbb6e144014229975ec2c4858` |
| `rightkit-vault-sync` | `850432349ec1d415dab8281b9a8b3bb82a321c3c` |
| `rightkit-vault-wasm` | `602deaf09f23ead7d28fb3339ce96b852020f838` |
| `rightkit-vault-workload` | `de04284e9c494f00cf16b3289143bd3e9d5727dc` |
