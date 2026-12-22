#!/bin/sh
# Registers the RightPass browser native-messaging host for the current user on Linux.
#
#   sh install-native-hosts.sh --host <absolute path to rightkit-vault-native-host> \
#       [--chrome-id <32 letters a to p>]... [--firefox-id <add-on id>]
#   sh install-native-hosts.sh --host <absolute path to rightkit-vault-native-host> --uninstall
#   sh install-native-hosts.sh --uninstall
#
# Writes the browser manifests under $HOME: Chrome, Chromium, Brave and Edge share one body, Firefox has its own.
# The host reads its allowlist from the manifests in its own folder (rightkit-vault-native-host identity.rs), so the
# same two bodies are also written beside --host as com.rightpass.vault.json and com.rightpass.vault.firefox.json.
# That folder must be writable by you. Each run replaces those two files, and removes any that this run does not
# need, so the host never keeps an allowlist from an older run. It reads no vault, starts no process and needs no
# root. Every value is checked against a fixed character set before it is written, so no argument can break the
# JSON. Extension ids come from the store listing or the signed add-on; none is guessed here.
set -eu

NAME="com.rightpass.vault"
HOST=""
CHROME_IDS=""
FIREFOX_ID=""
UNINSTALL=0

fail() {
  echo "install-native-hosts: $1" >&2
  exit 2
}

usage() {
  echo "usage: $0 --host <absolute path> [--chrome-id <id>]... [--firefox-id <id>] | --uninstall" >&2
  exit 2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --host)
      [ $# -ge 2 ] || usage
      HOST="$2"
      shift 2
      ;;
    --chrome-id)
      [ $# -ge 2 ] || usage
      printf '%s' "$2" | grep -Eq '^[a-p]{32}$' || fail "a Chrome extension id is 32 letters from a to p"
      CHROME_IDS="$CHROME_IDS $2"
      shift 2
      ;;
    --firefox-id)
      [ $# -ge 2 ] || usage
      printf '%s' "$2" | grep -Eq '^[A-Za-z0-9@._{}-]+$' || fail "a Firefox add-on id may use letters, digits and @ . _ { } -"
      FIREFOX_ID="$2"
      shift 2
      ;;
    --uninstall)
      UNINSTALL=1
      shift
      ;;
    *)
      usage
      ;;
  esac
done

# The browsers' manifest folders. XDG_CONFIG_HOME counts only when it is an absolute path, as the XDG spec requires.
CONFIG="$HOME/.config"
case "${XDG_CONFIG_HOME:-}" in
  /*) CONFIG="$XDG_CONFIG_HOME" ;;
esac
FIREFOX_DIR="$HOME/.mozilla/native-messaging-hosts"

# The file names the host reads beside its own executable. They match CHROMIUM_MANIFEST_FILE and FIREFOX_MANIFEST_FILE.
HOST_CHROMIUM_FILE="$NAME.json"
HOST_FIREFOX_FILE="$NAME.firefox.json"

# The folder the host reads its allowlist from. The host canonicalizes its own executable path (rightkit-vault-native-host
# main.rs own_dir), so a symlinked --host must be resolved to the real file before its folder is used.
host_folder() {
  resolved=$(readlink -f "$1") || fail "--host could not be resolved"
  printf '%s' "$resolved" | grep -Eq '^/[A-Za-z0-9._/+-]+$' || fail "the resolved --host path may use only letters, digits and . _ / + -"
  dirname "$resolved"
}

if [ "$UNINSTALL" -eq 1 ]; then
  for dir in "$CONFIG/google-chrome/NativeMessagingHosts" \
    "$CONFIG/chromium/NativeMessagingHosts" \
    "$CONFIG/BraveSoftware/Brave-Browser/NativeMessagingHosts" \
    "$CONFIG/microsoft-edge/NativeMessagingHosts" \
    "$FIREFOX_DIR"; do
    rm -f "$dir/$NAME.json"
    echo "removed $dir/$NAME.json if it was there"
  done
  if [ -n "$HOST" ]; then
    case "$HOST" in
      /*) ;;
      *) fail "--host must be an absolute path" ;;
    esac
    printf '%s' "$HOST" | grep -Eq '^/[A-Za-z0-9._/+-]+$' || fail "--host may use only letters, digits and . _ / + -"
    HOST_DIR=$(host_folder "$HOST") || exit 2
    rm -f "$HOST_DIR/$HOST_CHROMIUM_FILE" "$HOST_DIR/$HOST_FIREFOX_FILE"
    echo "removed the allowlist files beside $HOST if they were there"
  fi
  exit 0
fi

[ -n "$HOST" ] || usage
case "$HOST" in
  /*) ;;
  *) fail "--host must be an absolute path" ;;
esac
printf '%s' "$HOST" | grep -Eq '^/[A-Za-z0-9._/+-]+$' || fail "--host may use only letters, digits and . _ / + -"
[ -f "$HOST" ] && [ -x "$HOST" ] || fail "--host is not an executable file"
[ -n "$CHROME_IDS$FIREFOX_ID" ] || fail "give at least one --chrome-id or --firefox-id"
HOST_DIR=$(host_folder "$HOST") || exit 2
[ -d "$HOST_DIR" ] && [ -w "$HOST_DIR" ] || fail "the folder of --host must exist and be writable by you; the host reads its allowlist from there"

# Copies a finished body into place through a temporary name in the same folder, so a reader never sees half a file.
install_body() {
  dir="$1"
  body="$2"
  name="$3"
  mkdir -p "$dir"
  tmp="$dir/.$name.tmp"
  cat "$body" > "$tmp"
  chmod 644 "$tmp"
  mv -f "$tmp" "$dir/$name"
  echo "wrote $dir/$name"
}

# The fields both families share, and the lockdown upstream the engine expects (see extension/native-host-manifests).
body_head() {
  printf '{\n'
  printf '  "name": "%s",\n' "$NAME"
  printf '  "description": "RightPass native messaging host",\n'
  printf '  "path": "%s",\n' "$HOST"
  printf '  "type": "stdio",\n'
}

body_tail() {
  printf '  "rightkit_lockdown": {\n'
  printf '    "service": "rightpass-browser",\n'
  printf '    "app": "rp-browser",\n'
  printf '    "method": "vault.browser.lockdown"\n'
  printf '  }\n'
  printf '}\n'
}

BODY=$(mktemp "${TMPDIR:-/tmp}/rightpass-host.XXXXXX")
trap 'rm -f "$BODY"' EXIT INT TERM

if [ -n "$CHROME_IDS" ]; then
  {
    body_head
    printf '  "allowed_origins": [\n'
    first=1
    for id in $CHROME_IDS; do
      if [ "$first" -eq 1 ]; then first=0; else printf ',\n'; fi
      printf '    "chrome-extension://%s/"' "$id"
    done
    printf '\n  ],\n'
    body_tail
  } > "$BODY"
  for dir in "$CONFIG/google-chrome/NativeMessagingHosts" \
    "$CONFIG/chromium/NativeMessagingHosts" \
    "$CONFIG/BraveSoftware/Brave-Browser/NativeMessagingHosts" \
    "$CONFIG/microsoft-edge/NativeMessagingHosts"; do
    install_body "$dir" "$BODY" "$NAME.json"
  done
  install_body "$HOST_DIR" "$BODY" "$HOST_CHROMIUM_FILE"
else
  for dir in "$CONFIG/google-chrome/NativeMessagingHosts" \
    "$CONFIG/chromium/NativeMessagingHosts" \
    "$CONFIG/BraveSoftware/Brave-Browser/NativeMessagingHosts" \
    "$CONFIG/microsoft-edge/NativeMessagingHosts"; do
    rm -f "$dir/$NAME.json"
  done
  rm -f "$HOST_DIR/$HOST_CHROMIUM_FILE"
fi

if [ -n "$FIREFOX_ID" ]; then
  {
    body_head
    printf '  "allowed_extensions": [\n'
    printf '    "%s"\n' "$FIREFOX_ID"
    printf '  ],\n'
    body_tail
  } > "$BODY"
  install_body "$FIREFOX_DIR" "$BODY" "$NAME.json"
  install_body "$HOST_DIR" "$BODY" "$HOST_FIREFOX_FILE"
else
  rm -f "$FIREFOX_DIR/$NAME.json"
  rm -f "$HOST_DIR/$HOST_FIREFOX_FILE"
fi
