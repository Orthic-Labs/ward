# RightPass on Linux

Status: not runnable end to end. The Linux pieces below are written or already exist in the shared packages, but nothing has been compiled, run or tested on Linux. Every claim here is from reading source.

Scope comes from `docs/plans/2026-12-11-competitive/REGISTER.md` RP-C41 and RP-C85: Linux desktop, the `rp` command line and the Secret Service are in product scope, Linux does not block the private migration, and no Linux release may ship before the `glib` upgrade below.

## What exists

| Piece | Where | Status |
| --- | --- | --- |
| Secret Service key storage | `rightkit/crates/rightkit-credentials/src/linux.rs`, selected by `backend.rs:213` | Written. Uses `secret-service` 5.2 over the session bus (`Cargo.toml:53-54`). Fails closed: no bus, no provider or no `default` collection is `Unavailable`, with no file or memory fallback. Locked items return `InteractionRequired` unless the caller asked for interaction. |
| Vault key on Linux | `rightkit-password-vault` `engine.rs:117-133` (`OsKeyStore`), used by `crates/engine/src/lib.rs:158-159` | Written through the same `Store`. Not run. |
| Sealed service key for a headless host | `rightkit-credentials` `Store::sealed_service_key`, `store.rs:813` | Written, Linux only. Not used by RightPass. |
| `rp` command line | `crates/cli/src/main.rs`, `crates/cli/README.md` | Written. Needs `rightpass-engine` beside it. Shell completions: `rp completions bash|zsh|fish`. |
| Desktop entry | `packaging/linux/rightpass.desktop` | Written here. Its `Icon=rightpass` needs the icon installed at packaging time (see below). |
| Browser native host registration | `browser.install`, `browser.remove` and `browser.status` in the engine, from `rightkit-vault-native-host` | Shared with the other desktop systems. Writes the Chrome, Chromium, Brave, Edge and Firefox manifests under `$HOME` from the two bundled manifests, which are the only source of extension ids. Not run on Linux. |

## Blockers

1. Peer admission refuses every Linux caller. This is the decisive gap.
   - The engine's policy names only the macOS team and the Windows signer (`crates/engine/src/owner.rs`).
   - On Linux the signature check is `Unsupported` (`rightkit/crates/rightkit-daemon/src/peer_signature.rs`, the `platform` module for other systems, about line 1046). The policy's executable pins do not replace it, because the verifier always runs (`peer_signature.rs` `expectation`).
   - Result: any peer that goes through this verifier, including `rp` and the native host, is refused. No Linux vault call can succeed on that path.
   - Fix belongs in `rightkit-daemon`: a Linux identity for the peer (the package decides it). Then one line in `owner.rs`. The app must not implement the check. The choice of identity is a security decision for Adrian or the crypto review (RP-D12), not for this packet.
2. `glib` advisory. `deny.toml:17` and `.rightkit/advisory-exceptions.json` exempt `RUSTSEC-2024-0429` because GTK is Linux-only. The exemption ends when any Linux target ships. Upgrade past `glib 0.18.5` first (RP-C41, RP-C85).
3. Desktop bundle. `src-tauri/tauri.conf.json` lists only `nsis` as a bundle target (line 42) and bundles `rightpass-engine` and `rightkit-vault-native-host` as external binaries (line 44). Linux bundle targets (for example deb and AppImage) and their signing are not written. `src-tauri` is outside this packet.
4. Clipboard. `rightkit-clipboard` returns an error on Linux and has no concealed-clipboard flag (`docs/plans/2026-12-11-competitive/README.md`, the `rightkit-clipboard` row). Packet P18 owns it. Until then secrets cannot be copied on Linux through the shared package.
5. Browser extension ids. The manifests need the real Chrome store id and the signed Firefox add-on id. `extension/README.md` records that registering them is not done. Registration refuses a placeholder id and guesses nothing.
6. Passkeys and Linux autofill are not in this packet. They belong to P17 and P38.
7. Wayland and X11. No code or test in the repository shows either path. Not checked.

## Install shape (once the blockers are cleared)

- Binaries installed side by side: `rightpass` (desktop), `rightpass-engine`, `rp`, `rightkit-vault-native-host`.
- Desktop entry: copy `packaging/linux/rightpass.desktop` to `~/.local/share/applications/` (or the system path). Install `src-tauri/icons/128x128.png` as `hicolor/128x128/apps/rightpass.png`.
- Native hosts: put `com.rightpass.vault.json` and `com.rightpass.vault.firefox.json` (from `extension/native-host-manifests/`, holding the real ids) beside `rightpass-engine` and `rightkit-vault-native-host`; the host reads its allowlist from its own folder. Then connect the browsers in the app window (`browser.install`) and disconnect them there (`browser.remove`). The one-shot engine command line only reports (`browser.status`). A browser with no profile folder is skipped, and an entry that names another program is left alone.
- Without the app window, a package or install script registers with explicit ids: `rightkit-vault-native-host register --host <absolute path> --chrome-id <id> --firefox-id <id>`; `register --status --host <absolute path>` reports and `register --uninstall --host <absolute path>` removes; without `--host`, an uninstall leaves the two allowlist files beside the host. This one creates missing browser folders and replaces an entry of the same name. Not run on Linux.
- Shell completions: `rp completions bash > ~/.local/share/bash-completion/completions/rp`.

## Checks still to run

None has run. Each one needs a Linux machine with a Secret Service provider (for example GNOME Keyring or KeePassXC in Secret Service mode) and a session bus.

- Build the workspace through `gate` on Linux, naming each crate.
- Store and read one synthetic secret through `rightkit-credentials` (`Store::set_str`, `Store::get_text`), then delete it. Check the locked-collection case returns `InteractionRequired`.
- Confirm that with no session bus the call returns `Unavailable` and writes nothing to disk.
- After blocker 1 is cleared: `rp status` returns `ok` through a signed or otherwise admitted engine, and `rp status` with the engine missing returns exit 12.
- With synthetic extension ids in the two manifests, connecting the browsers in the app window writes one manifest for each browser present, and disconnecting removes only those. Check the JSON parses.

Nothing in this document is a pass. Each row above is blocked or not run until its output is read on Linux.
