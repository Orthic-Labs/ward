#!/usr/bin/env bash
# Puts the macOS AutoFill extension and both provisioning profiles into a built, unsigned Tauri Ward.app
# (Contents/PlugIns), so Safari on a Mac can offer Ward. It signs nothing: right-package signs the extension and the app
# with the entitlements right-package.json names (packaging/macos), then makes the DMG and the updater archive.
#
#   scripts/embed-macos-extension.sh <Ward.app>
#
# Environment:
#   HOST_PROFILE    provisioning profile of com.orthiclabs.ward with AutoFill, App Group and keychain group (required).
#   APPEX_PROFILE   the same for com.orthiclabs.ward.autofill (required).
#
# Requires Artifacts/WardFFI.xcframework (scripts/build-xcframework.sh).
set -euo pipefail

APPLE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP="${1:?usage: embed-macos-extension.sh <Ward.app>}"
: "${HOST_PROFILE:?}" "${APPEX_PROFILE:?}"

[[ -d "${APP}/Contents" ]] || { echo "error: not an app bundle: ${APP}" >&2; exit 1; }
[[ -d "${APPLE_DIR}/Artifacts/WardFFI.xcframework" ]] || { echo "error: build the xcframework first" >&2; exit 1; }

plist() { /usr/libexec/PlistBuddy -c "Print :$2" "$1"; }
[[ "$(plist "${APP}/Contents/Info.plist" CFBundleIdentifier)" == "com.orthiclabs.ward" ]] \
  || { echo "error: the host is not com.orthiclabs.ward" >&2; exit 1; }
VERSION="$(plist "${APP}/Contents/Info.plist" CFBundleShortVersionString)"
BUILD="$(plist "${APP}/Contents/Info.plist" CFBundleVersion)"

WORK="$(mktemp -d)"
trap 'rm -rf "${WORK}"' EXIT

(cd "${APPLE_DIR}" && xcodegen generate)
xcodebuild -project "${APPLE_DIR}/Ward.xcodeproj" -target WardAutoFill-macOS -configuration Release \
  SYMROOT="${WORK}/build" MARKETING_VERSION="${VERSION}" CURRENT_PROJECT_VERSION="${BUILD}" \
  ARCHS="$(lipo -archs "${APP}/Contents/MacOS/$(plist "${APP}/Contents/Info.plist" CFBundleExecutable)")" \
  CODE_SIGNING_ALLOWED=NO build

APPEX="${APP}/Contents/PlugIns/WardAutoFill-macOS.appex"
mkdir -p "${APP}/Contents/PlugIns"
rm -rf "${APPEX}"
ditto "${WORK}/build/Release/WardAutoFill-macOS.appex" "${APPEX}"
cp "${APPEX_PROFILE}" "${APPEX}/Contents/embedded.provisionprofile"
cp "${HOST_PROFILE}" "${APP}/Contents/embedded.provisionprofile"

echo "==> embedded ${APPEX} (unsigned; right-package signs it)"
