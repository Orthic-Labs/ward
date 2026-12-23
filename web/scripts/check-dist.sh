#!/usr/bin/env bash
# Checks web/dist against its own manifest: every file is listed with its hash, and nothing is inline or from another origin.
set -euo pipefail
cd "$(dirname "$0")/.."
exec node node_modules/@rightkit/release/web-dist-check.mjs --dist dist
