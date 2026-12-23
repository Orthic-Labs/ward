#!/usr/bin/env bash
# The CI step's entry. The check of the built extension is @rightkit/vault-extension-core's, run by build.mjs.
set -euo pipefail
exec node "$(dirname "$0")/build.mjs" --check
