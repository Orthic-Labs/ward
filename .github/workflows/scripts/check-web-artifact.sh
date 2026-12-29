#!/usr/bin/env bash
# Checks a downloaded `ward-web-<sha>` artifact before it is published or taken as what the live site should serve.
# Every file is checked against the manifest, `_worker.js` included, and nothing may be in the folder that the
# manifest does not list.
#
# usage: check-web-artifact.sh <artifact dir> <expected commit>   (run from the root of a checkout of that commit)
set -euo pipefail

[ "$#" -eq 2 ] || { echo "usage: check-web-artifact.sh <artifact dir> <expected commit>" >&2; exit 2; }
dist="$1"
expected_sha="$2"

refuse() { echo "::error::$1" >&2; exit 1; }

# web-dist-check.mjs lists regular files only and skips every name that starts with `build-manifest.json`, at any depth,
# so a file so named, or a link, would be published unchecked. Only the manifest and its checksum may be left out.
unchecked="$(cd "$dist" && find . \( ! -type f ! -type d -o -name 'build-manifest.json*' \) \
  ! -path ./build-manifest.json ! -path ./build-manifest.json.sha256)"
[ -z "$unchecked" ] || refuse "files the manifest cannot vouch for: $(tr '\n' ' ' <<<"$unchecked")"

# The checksum that travelled with the artifact goes first: the dist check below writes this file again.
(cd "$dist" && sha256sum --check --strict build-manifest.json.sha256) || refuse "build-manifest.json does not match its checksum"
# A passing check prints the manifest's checksum line. A Node without `import.meta.main` runs nothing and exits 0, so
# the line is required as well as the exit code.
checked="$(node web/scripts/web-dist-check.mjs --dist "$dist")" || refuse "the artifact does not match its manifest"
[[ "$checked" =~ ^[0-9a-f]{64}\ \ build-manifest\.json$ ]] || refuse "the dist check did not run"

[ -f "$dist/_worker.js" ] || refuse "no _worker.js in the artifact"
manifest_commit="$(jq -er '.commit' "$dist/build-manifest.json")"
[ "$manifest_commit" = "$expected_sha" ] || refuse "manifest commit ${manifest_commit} is not ${expected_sha}"
