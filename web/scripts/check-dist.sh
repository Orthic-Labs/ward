#!/usr/bin/env bash
# Checks web/dist against its own manifest: every file is listed with its hash, and nothing is inline or from another origin.
set -euo pipefail
cd "$(dirname "$0")/../dist"
fail() { echo "$1" >&2; exit 1; }
sha() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
jq -r '.files[] | "\(.sha256)  \(.path)"' build-manifest.json | sha -c - >/dev/null || fail "a file does not match the manifest"
diff <(find . -type f ! -name 'build-manifest.json*' | sed 's|^\./||' | sort) <(jq -r '.files[].path' build-manifest.json | sort) || fail "the manifest does not list exactly what is in dist"
if grep -Eq '<script[^>]*>[^<]' index.html; then fail "inline script in index.html"; fi
if grep -Eq '(src|href)="https?://' index.html; then fail "third-party URL in index.html"; fi
grep -q 'Content-Security-Policy' index.html || fail "no CSP in index.html"
grep -q 'frame-ancestors' _headers || fail "no frame-ancestors in _headers"
sha build-manifest.json | tee build-manifest.json.sha256
