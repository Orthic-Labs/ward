#!/usr/bin/env bash
# Bills of materials for what Ward ships, one per lockfile, and their SHA-256 sums.
# usage: sbom.sh <output dir>   (from the root of a checkout; needs cargo, node and pnpm 12)
set -euo pipefail

[ "$#" -eq 1 ] || { echo "usage: sbom.sh <output dir>" >&2; exit 2; }
out="$(mkdir -p "$1" && cd "$1" && pwd)"
here="$(cd "$(dirname "$0")" && pwd)"
version="$(node -p 'require("./package.json").version')"

cargo_bom() {
  cargo metadata --format-version 1 --locked --manifest-path "$1" | node "$here/cargo-sbom.mjs" "$2" "$version" >"$out/$2.cdx.json"
}
cargo_bom Cargo.toml ward-native
cargo_bom web/wasm/Cargo.toml ward-web-wasm

# pnpm stamps a random serial number and the time; both go, so the same lockfile gives the same bytes.
unstamp='const b = require(process.argv[1]); delete b.serialNumber; delete b.metadata.timestamp;
require("node:fs").writeFileSync(process.argv[1], JSON.stringify(b, null, 2) + "\n");'
npm_bom() {
  (cd "$1" && pnpm sbom --sbom-format cyclonedx --sbom-type application --prod --lockfile-only --out "$out/$2.cdx.json" >/dev/null)
  node -e "$unstamp" "$out/$2.cdx.json"
}
npm_bom . ward-desktop-screens
npm_bom web ward-web-screens
npm_bom extension ward-extension

(cd "$out" && sha256sum -- *.cdx.json >SHA256SUMS)
