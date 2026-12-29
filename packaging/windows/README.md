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
* **PRF.** Not supported and not advertised; see the experiment below.

## What needs newer RightKit

The crate's Windows program needs `rightkit-passkeys` 0.2.7 (`--sync` calls `win::sync_passkeys`); with the pinned 0.2.6
it does not compile for Windows. With 0.2.7 the provider also gives Windows the passkey list when it starts and before it
exits, offers a chooser when several passkeys match, and unlocks a locked vault before creating one.

* **The list stays empty** until `vault.passkey.all` returns `user_handle` for each passkey. Windows requires it, and
  `sync_passkeys` changes nothing without it.
* **Unlock** needs `vault.passkey.unlock` (`rightkit-vault-engine` 0.6.0). Without it a locked vault is declined.
* **Ward does not yet run `ward-passkey-provider.exe --sync`** after it edits passkeys or unlocks. It should.
* **Cancel does not close the chooser.** If Windows cancels a request while the account boxes are open, they stay until
  answered. Nothing is signed afterwards. The boxes are in `rightkit-passkeys` (`win::ffi::choose_account`).

## PRF experiment (run on the Dell before any PRF code)

Question: what does Windows 11 hand a plug-in for the WebAuthn `prf` extension, and what must the plug-in return? The
header has the request fields but documents neither format. Ward logs no request bytes, so use Microsoft's sample under a
debugger, with made-up accounts only.

1. Record the build (`winver`), at least 10.0.26100.6725.
2. Build and run `Samples/PasskeyManager` from `microsoft/Windows-classic-samples` in Visual Studio. Its
   `authenticatorGetInfo` (`PluginManagement/PluginRegistrationManager.cpp`, `RegisterPlugin`) already advertises `prf`
   and `hmac-secret`. Switch it on in Settings > Accounts > Passkeys > Advanced options.
3. In `PluginAuthenticator/PluginAuthenticatorImpl.cpp` set breakpoints in `MakeCredential` and `GetAssertion` after
   the call that decodes the request. To attach, set "Debug > Other Debug Targets > Debug Installed App Package" with
   "do not launch" ticked.
4. On a WebAuthn PRF test page over HTTPS, in Edge, create a passkey with PRF, using a first salt of 32 bytes of `0x01`.
   Then sign in with that salt, and again with a second salt of 32 bytes of `0x02`.
5. At each breakpoint write down, with lengths and hex:
   * make: `lPrfExt`, `lHmacSecretExt`, `pHmacSecretMcExtension`, `cbHmacSecretSaltValues`, `pbHmacSecretSaltValues`,
     `pbCborExtensionsMap`;
   * get: `pHmacSaltExtension`, `cbHmacSecretSaltValues`, `pbHmacSecretSaltValues`, `pbCborExtensionsMap`;
   * both: the whole `pbEncodedRequest`.
6. Decide from the bytes: are the salts in the clear or encrypted to a key agreement (`pKeyAgreement`)? Are they the
   page's salts or `SHA-256("WebAuthn PRF" || 0x00 || salt)`?
7. Find the reply Windows accepts. In `GetAssertion`, add to the response's authenticator data (set the ED flag, and
   sign over it) the CBOR map `{"hmac-secret": h'<32 bytes of 0xAA>'}`, and see whether the page's `prf.results.first`
   is those bytes. If not, try the same value in `unsignedExtensionOutputs` of `WEBAUTHN_CTAPCBOR_GET_ASSERTION_RESPONSE`
   as `{"prf": {"results": {"first": h'...'}}}`. For two salts use 64 bytes.
8. Record each attempt: what was sent, what the page received, and any `NotAllowedError`.

The result to send back: the captured fields, which reply reached the page, and the build.

## Microsoft documentation used

* <https://learn.microsoft.com/en-us/windows/apps/develop/security/third-party>
* <https://learn.microsoft.com/en-us/windows/win32/api/webauthnplugin/>
* <https://learn.microsoft.com/en-us/windows/win32/api/webauthnplugin/nf-webauthnplugin-webauthnpluginauthenticatoraddcredentials>
* <https://learn.microsoft.com/en-us/windows/apps/desktop/modernize/grant-identity-to-nonpackaged-apps>
* <https://github.com/microsoft/webauthn> (`webauthnplugin.h`, README)
* <https://github.com/microsoft/Windows-classic-samples/tree/main/Samples/PasskeyManager>
