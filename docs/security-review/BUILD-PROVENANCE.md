# Reproducible builds and provenance

Plan step P8.1.

| What | State on 29 December 2026 |
|---|---|
| Web vault (20 files, `_worker.js` and the sync Worker included) | Two builds of `9a39ad9` from two folders on one Linux machine are identical. Not yet rebuilt on a second machine |
| Web WASM | Same: `114bbe70fe04854ac0e6e559ec49c38f60e3142f3690c9380887ea0c0f31a98e` |
| Bills of materials | `.github/workflows/scripts/sbom.sh <dir>` writes CycloneDX for the five lockfiles (native, web WASM, desktop screens, web screens, extension); two runs give the same sums |
| Rebuild on two machines and provenance record | `.github/workflows/rebuild-web.yml`, not yet run |
| Signed build attestation | Not set up: it publishes to a public log, so it is the owner's decision |
| Desktop, iPhone, Android, Windows binaries | Not reproducible-checked. They are built and signed through Gate and `right-release`, which own their bills of materials and provenance |

To repeat the web check:

```
cd web
pnpm install --frozen-lockfile --ignore-scripts
pnpm exec rightkit-vault-wasm-build --install-tools
VITE_BUILD_COMMIT=<full commit> pnpm run build:release
bash scripts/check-dist.sh
sha256sum dist/build-manifest.json
```
