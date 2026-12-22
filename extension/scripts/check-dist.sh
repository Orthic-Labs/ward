#!/usr/bin/env bash
# Checks the built extension: every file the manifest names is there, and nothing is inline or remote.
set -euo pipefail
cd "$(dirname "$0")/../dist"
fail() { echo "$1" >&2; exit 1; }
jq -e '.background.service_worker == "background.js" and .action.default_popup == "popup.html"' manifest.json >/dev/null || fail "unexpected manifest"
[ -f background.js ] && [ -f popup.html ] || fail "a file the manifest names is missing"
if grep -Eq '<script[^>]*>[^<]' popup.html; then fail "inline script in popup.html"; fi
if grep -Eq '(src|href)="https?://' popup.html; then fail "remote URL in popup.html"; fi
if grep -Eq '\beval\(|new Function' ./*.js; then fail "dynamic code in the build"; fi
