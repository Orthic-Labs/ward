# Ward on Windows: the passkey provider package

Ward stays an NSIS install. A signed **identity package** (an MSIX with no program in it) is registered over the install
folder, which gives `ward-passkey-provider.exe` what Windows requires of a passkey provider.

| File | What it is |
| --- | --- |
| `AppxManifest.xml` | The identity package: the COM server Windows starts for passkey requests |
| `ward-passkey-provider.exe.manifest` | Embedded in the program by `crates/win-passkey/build.rs`; ties it to the package |
| `passkey-hooks.nsh` | Installer: signs and registers the package, registers the provider; removes the package on uninstall |
| `right-stage.root.json` | The `identity` step for `right-stage`; goes to the repository root as `right-stage.json` |
| `assets/` | The package logos, resized from `src-tauri/icons/icon.png` |
| `check-on-dell.ps1` | Checks of an installed build |

## Blocked: signing the identity package

`passkey-hooks.nsh` signs the MSIX the way `right-stage`'s README says (`right-package sign`). That command refuses any
file that does not start with `MZ` (`r2-upload/qa.go`, `CheckWindowsSigningInput`), so it refuses every MSIX. Do not add
the include below until RightKit can sign one.

## Not wired yet

These files are outside `packaging/windows`; until they change, the installer does not ship the provider.

1. Root `right-stage.json`: the content of `right-stage.root.json`.
2. `.gate.toml`, Windows package step: build `ward-passkey-provider` (`-p ward-win-passkey`), copy it to
   `src-tauri/binaries/ward-passkey-provider-x86_64-pc-windows-msvc.exe`, and run `right-stage right-stage.json` before
   `tauri build`.
3. `src-tauri/tauri.windows.conf.json` (a new file, so the Mac build is untouched). `externalBin` replaces the list, so it
   names all of them:

   ```json
   {
     "bundle": {
       "externalBin": ["binaries/ward-engine", "binaries/ward-browser-host", "binaries/ward-cli", "binaries/ward-mcp", "binaries/ward-passkey-provider"],
       "resources": {
         "../packaging/windows/out/WardIdentity.msix": "WardIdentity.msix",
         "../packaging/windows/out/Assets": "Assets"
       }
     }
   }
   ```
4. `src-tauri/windows/installer-hooks.nsh`, after the existing include:
   `!include "${__FILEDIR__}\..\..\packaging\windows\passkey-hooks.nsh"`

## What this does not do

* **Stop another program removing Ward as a provider altogether.** `--unregister` is refused, but any program running as
  the same person can still remove the identity package (`Remove-AppxPackage`). That is how per-user packages work.

* **Passwords.** Windows has a plugin API for passkeys only. No Microsoft API found lets a password manager serve
  passwords to other apps through a system prompt. Password filling stays with the browser extension and quick access.
* **Creating a passkey while the vault is locked.** A sign-in unlocks a locked vault (the engine asks Windows Hello,
  then Windows asks again for the sign-in itself). A creation still declines: its only engine call before the prompt is
  the same status call Windows polls for the lock state, so it needs an unlock step in `rightkit-passkeys`. The unlock
  needs an engine with `vault.passkey.unlock` (`rightkit-vault-engine` 0.6.0); with the pinned 0.5.1 it fails and the
  vault stays locked.
* **Listing Ward passkeys in browser autofill** (`WebAuthNPluginAuthenticatorAddCredentials`) and **PRF**: the engine
  can list the passkeys (`vault.passkey.all`), but `rightkit-passkeys` has no binding that hands them to Windows, and
  this crate has no unsafe code. PRF needs `rightkit-passkeys` too.

## Microsoft documentation used

* <https://learn.microsoft.com/en-us/windows/apps/develop/security/third-party>
* <https://learn.microsoft.com/en-us/windows/win32/api/webauthnplugin/>
* <https://learn.microsoft.com/en-us/windows/win32/api/webauthnplugin/nf-webauthnplugin-webauthnpluginauthenticatoraddcredentials>
* <https://learn.microsoft.com/en-us/windows/apps/desktop/modernize/grant-identity-to-nonpackaged-apps>
* <https://github.com/microsoft/webauthn> (`webauthnplugin.h`, README)
* <https://github.com/microsoft/Windows-classic-samples/tree/main/Samples/PasskeyManager>
