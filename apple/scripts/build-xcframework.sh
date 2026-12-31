#!/usr/bin/env bash
set -euo pipefail

# Assembles apple/Artifacts/WardFFI.xcframework from crates/apple-ffi (ward-apple-ffi)
# for iOS device (aarch64-apple-ios), iOS simulator (aarch64-apple-ios-sim), and macOS
# (aarch64-apple-darwin, optionally universal with x86_64-apple-darwin), verifies exported
# ABI 9 `rkvp_*` symbols in every platform archive, and runs `xcodegen generate`.
#
# Run on a Mac primary checkout (never inside an edit-only worktree under OD-21/Decision 9).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APPLE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_ROOT="$(cd "${APPLE_DIR}/.." && pwd)"
OUT_DIR="${APPLE_DIR}/Artifacts"
XCFRAMEWORK_PATH="${OUT_DIR}/WardFFI.xcframework"
TARGET_DIR="${CARGO_TARGET_DIR:-${REPO_ROOT}/target}"

INCLUDE_MACOS_X86_64="${INCLUDE_MACOS_X86_64:-0}"
RUN_XCODEGEN="${RUN_XCODEGEN:-1}"

REQUIRED_SYMBOLS=(
  "_rkvp_abi_version"
  "_rkvp_vault_open"
  "_rkvp_vault_close"
  "_rkvp_vault_identities"
  "_rkvp_password_fill"
  "_rkvp_password_fill_at"
  "_rkvp_password_candidates_at"
  "_rkvp_passkey_assert"
  "_rkvp_vault_enrol"
  "_rkvp_vault_fill_items"
  "_rkvp_card_fill"
  "_rkvp_address_fill"
  "_rkvp_save_login"
  "_rkvp_passkey_create"
  "_rkvp_generate_password"
  "_rkvp_buffer_free"
  "_rkvp_unlock_header"
  "_rkvp_phone_install"
  "_rkvp_phone_sync"
  "_rkvp_phone_prepare"
  "_rkvp_phone_live_begin"
  "_rkvp_phone_live_wait"
  "_rkvp_one_time_code"
  "_rkvp_signal_queue"
  "_rkvp_signals_apply"
  "_rkvp_login_entries"
  "_rkvp_phone_account"
  "_rkvp_join_begin"
  "_rkvp_join_step"
  "_rkvp_join_close"
  "_rkvp_must_lock"
  "_rkvp_passkey_register"
  "_rkvp_pair_join_begin"
  "_rkvp_recovery_begin"
  "_rkvp_vault_items"
)

require_tool() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "error: required tool '$1' not found on PATH" >&2
    exit 1
  fi
}

PREBUILT_ARCHIVES=0
if [[ -n "${IOS_LIB:-}" && -n "${SIM_LIB:-}" && -n "${MAC_ARM_LIB:-}" ]]; then
  PREBUILT_ARCHIVES=1
fi

require_tool xcrun
require_tool xcodebuild
if [[ "${RUN_XCODEGEN}" == "1" ]]; then
  require_tool xcodegen
fi

if [[ "${PREBUILT_ARCHIVES}" == "0" ]]; then
  require_tool cargo
  require_tool rustup

  TARGETS=("aarch64-apple-ios" "aarch64-apple-ios-sim" "aarch64-apple-darwin")
  if [[ "${INCLUDE_MACOS_X86_64}" == "1" ]]; then
    TARGETS+=("x86_64-apple-darwin")
  fi

  installed_targets="$(rustup target list --installed)"
  for target in "${TARGETS[@]}"; do
    if ! grep -qx "${target}" <<<"${installed_targets}"; then
      echo "error: rustup target '${target}' is not installed (run: rustup target add ${target})" >&2
      exit 1
    fi
  done

  echo "==> Building ward-apple-ffi release staticlibs"
  for target in "${TARGETS[@]}"; do
    echo "    cargo build --release -p ward-apple-ffi --target ${target}"
    cargo build --manifest-path "${REPO_ROOT}/Cargo.toml" --release -p ward-apple-ffi --target "${target}"
  done

  IOS_LIB="${TARGET_DIR}/aarch64-apple-ios/release/libward_apple_ffi.a"
  SIM_LIB="${TARGET_DIR}/aarch64-apple-ios-sim/release/libward_apple_ffi.a"
  MAC_ARM_LIB="${TARGET_DIR}/aarch64-apple-darwin/release/libward_apple_ffi.a"
else
  echo "==> Using prebuilt ward-apple-ffi archives (Gate outputs)"
fi

verify_symbols() {
  local label="$1"
  local archive="$2"
  if [[ ! -f "${archive}" ]]; then
    echo "error: missing archive for ${label}: ${archive}" >&2
    exit 1
  fi
  echo "==> Verifying exported ABI 9 rkvp_* symbols in ${label}"
  local exported
  exported="$(xcrun nm -gU --no-llvm-bc "${archive}")"
  for sym in "${REQUIRED_SYMBOLS[@]}"; do
    if ! grep -Fq " ${sym}" <<<"${exported}"; then
      echo "error: symbol '${sym}' missing from ${label} (${archive})" >&2
      exit 1
    fi
  done
  echo "    verified ${#REQUIRED_SYMBOLS[@]} required symbols in ${label}"
}

verify_symbols "iOS device (aarch64-apple-ios)" "${IOS_LIB}"
verify_symbols "iOS simulator (aarch64-apple-ios-sim)" "${SIM_LIB}"
verify_symbols "macOS arm64 (aarch64-apple-darwin)" "${MAC_ARM_LIB}"

MAC_LIB="${MAC_ARM_LIB}"
TMP_LIPO_DIR=""
cleanup() {
  if [[ -n "${TMP_LIPO_DIR}" && -d "${TMP_LIPO_DIR}" ]]; then
    rm -rf "${TMP_LIPO_DIR}"
  fi
}
trap cleanup EXIT

if [[ "${INCLUDE_MACOS_X86_64}" == "1" ]]; then
  MAC_X64_LIB="${TARGET_DIR}/x86_64-apple-darwin/release/libward_apple_ffi.a"
  verify_symbols "macOS x86_64 (x86_64-apple-darwin)" "${MAC_X64_LIB}"
  TMP_LIPO_DIR="$(mktemp -d)"
  MAC_LIB="${TMP_LIPO_DIR}/libward_apple_ffi.a"
  xcrun lipo -create "${MAC_ARM_LIB}" "${MAC_X64_LIB}" -output "${MAC_LIB}"
fi

echo "==> Assembling ${XCFRAMEWORK_PATH}"
mkdir -p "${OUT_DIR}"
rm -rf "${XCFRAMEWORK_PATH}"
xcodebuild -create-xcframework \
  -library "${IOS_LIB}" \
  -library "${SIM_LIB}" \
  -library "${MAC_LIB}" \
  -output "${XCFRAMEWORK_PATH}"

if [[ "${RUN_XCODEGEN}" == "1" ]]; then
  echo "==> Generating apple/Ward.xcodeproj via xcodegen"
  (cd "${APPLE_DIR}" && xcodegen generate)
fi

echo "==> Done: ${XCFRAMEWORK_PATH}"
