#!/usr/bin/env bash
# Puts the macOS AutoFill extension into a built Tauri Ward.app (Contents/PlugIns) and signs both, so Safari on a Mac can
# offer Ward. Run after the Tauri build and before notarisation and packaging: the DMG and the updater archive must be
# made from the app this leaves behind.
#
#   scripts/embed-macos-extension.sh <Ward.app>
#
# Environment:
#   SIGN_IDENTITY     Developer ID Application identity (required).
#   HOST_PROFILE      provisioning profile of com.orthiclabs.ward with AutoFill, App Group and keychain group (required).
#   APPEX_PROFILE     the same for com.orthiclabs.ward.autofill (required).
#   HOST_ENTITLEMENTS the app's complete entitlements, holding at least App/macOS/Ward.host.entitlements (default: that file).
#
# Requires Artifacts/WardFFI.xcframework (scripts/build-xcframework.sh).
set -euo pipefail

APPLE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP="${1:?usage: embed-macos-extension.sh <Ward.app>}"
: "${SIGN_IDENTITY:?}" "${HOST_PROFILE:?}" "${APPEX_PROFILE:?}"
HOST_ENTITLEMENTS="${HOST_ENTITLEMENTS:-${APPLE_DIR}/App/macOS/Ward.host.entitlements}"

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

# The checked-in entitlements use $(AppIdentifierPrefix), which only Xcode expands.
sed 's/\$(AppIdentifierPrefix)/6KLGD3LLKF./g' "${APPLE_DIR}/Extension/macOS/WardAutoFill.entitlements" \
  > "${WORK}/appex.entitlements"
/usr/libexec/PlistBuddy -c "Add :com.apple.application-identifier string 6KLGD3LLKF.com.orthiclabs.ward.autofill" \
  "${WORK}/appex.entitlements"
/usr/libexec/PlistBuddy -c "Add :com.apple.developer.team-identifier string 6KLGD3LLKF" "${WORK}/appex.entitlements"

codesign --force --timestamp --options runtime --sign "${SIGN_IDENTITY}" \
  --entitlements "${WORK}/appex.entitlements" "${APPEX}"
codesign --force --timestamp --options runtime --sign "${SIGN_IDENTITY}" \
  --entitlements "${HOST_ENTITLEMENTS}" "${APP}"
codesign --verify --deep --strict --verbose=2 "${APP}"
codesign --display --entitlements - "${APPEX}"
echo "==> embedded ${APPEX}"
