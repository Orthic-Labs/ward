# ward-win-passkey

The Ward Windows 11 passkey provider (W2-03). Binary `ward-passkey-provider`, library `ward_win_passkey`.

Windows 11 lets a password manager register as a passkey provider through the WebAuthn plugin authenticator API. The OS
then activates the provider's COM server for passkey requests from browsers and apps and calls `MakeCredential`,
`GetAssertion` and `CancelOperation` with the CTAP2 request. This crate builds that COM server's program. The server
itself is `rightkit_passkeys::plugin`; this crate supplies the class id, names, engine values, framing and wording.

Build status: an earlier version passed 16/16 Gate workspaces on macOS and Windows (`7a40eab4`). The current one is
tested on Linux and type-checked for Windows only. It has not been linked on Windows, packaged, signed or run on a Windows 11 (`>= 10.0.26100.6725`) device; the API surface was written against
Windows SDK 10.0.26100.0 headers and Microsoft's PasskeyManager sample.

## How it fits

```
browser or app -> Windows -> IPluginAuthenticator (this program, COM server)
                                   |  OS signature check, CBOR decode, Windows Hello (OS prompt)
                                   v
                       ward-passkey service of the engine  (rightkit-passkeys runs here)
                                   |
                                   v
                          the vault (the one holder of keys)
```

* The provider holds no key and no passkey. The engine does, and runs `rightkit-passkeys` (origin, relying-party and
  public-suffix checks, exact authenticator data and flags). AAGUID is all zero until Ward registers one; synced
  credentials report sign counter 0.
* Every operation, in order: transaction id is new, the OS signature over the request verifies, the request decodes and
  asks for nothing unsupported, the engine is unlocked and has exactly one matching passkey, Windows verifies the person
  (the plugin API's user-verification path), and only then the engine creates or signs.
* A locked vault, an engine that is not running, a refusal and a cancellation all come back as failures the OS names
  `NotAllowedError` (`NTE_DEVICE_NOT_FOUND`, `NTE_NOT_FOUND`, `NTE_USER_CANCELLED`, from `WebAuthNGetErrorName` in
  webauthn.h), so the page and the OS fall back to their other providers.
* `CancelOperation` trips the operation's cancel switch. The OS ends its own Windows Hello prompt for a cancelled
  transaction; the ceremony checks the switch again before anything is signed.

### The engine endpoint

The engine hosts a second local service, `ward-passkey` (`rightkit-vault-engine`, `src/passkey.rs`), next to the vault
broker. It is not a label on the broker: the broker's method lists belong to the published vault crate, and the window
list includes `reveal`. The endpoint serves four methods for the app label `ward-passkey` only, and admits a caller only if
it is signed by the Ward owner identity (`crates/engine/src/owner.rs`: the macOS team and the Windows signer) and
is the `ward-passkey-provider` executable installed beside the engine.

| Method | Needs | Answer |
| --- | --- | --- |
| `vault.passkey.status` | | `{unlocked}` |
| `vault.passkey.list` | `rp_id`, `allow` | names and credential ids, no key and no user handle |
| `vault.passkey.create` | `user_proof = "verification"` | `{credential_id, authenticator_data}`, after the passkey is stored |
| `vault.passkey.get` | `user_proof = "verification"` | `{credential_id, authenticator_data, signature, user_handle}` |
| `vault.passkey.unlock` | (engine 0.6.0) | `{unlocked}`, after the engine's own Windows Hello check |

A sign-in that finds the vault locked calls `unlock` once, on a connection that waits up to 120 seconds for the person,
and then lists again (`engine::Unlocking`). Nothing else raises that prompt.

## Register the provider in Windows Settings

Needs Windows 11 24H2 or 25H2 at build 26100.6725 or 26200.6725 or later, and Ward installed with its identity package
(see `packaging/windows/README.md`). A loose copy of the program cannot register: the call needs the package identity.

1. Install Ward. The installer registers the identity package and runs `ward-passkey-provider.exe --register`.
2. Open **Settings > Accounts > Passkeys > Advanced options**, switch **Ward** on, and pass the Windows Hello check.
   No program can do this step for the person.
3. Start Ward and unlock the vault. With the vault locked, a sign-in asks Windows Hello to unlock it; creating a passkey
   is declined.
4. Try it on a test site such as webauthn.io: create a passkey, choose Ward, pass Windows Hello; then sign in.
   `ward-passkey-provider.exe --status`, run from the install folder, says whether the provider is switched on.

To stop using it, switch Ward off in the same Settings page, or uninstall Ward. `--unregister` is refused: the program
cannot tell its owner from any other program that starts it (finding S24).

## The Windows API surface, and how each name was confirmed

All of it is declared by hand in `rightkit-passkeys` (`src/plugin/win/ffi.rs`), because the `windows` crate 0.62.2 in Cargo.lock has no plugin API.
The functions are looked up in `webauthn.dll` at run time, so an older build gives a clean "unsupported". Confirmed
against `webauthnplugin.h` and `pluginauthenticator.h` of Windows SDK 10.0.26100.0 on this machine, and against the
sample's source where noted.

| Name | Confirmed by |
| --- | --- |
| `WebAuthNPluginAddAuthenticator`, `WebAuthNPluginFreeAddAuthenticatorResponse`, `WEBAUTHN_PLUGIN_ADD_AUTHENTICATOR_OPTIONS` and `_RESPONSE` | header, struct layout and field order; sample's registration |
| `WebAuthNPluginRemoveAuthenticator`, `WebAuthNPluginGetAuthenticatorState` (`AUTHENTICATOR_STATE` 0 disabled, 1 enabled) | header; sample |
| `WebAuthNPluginGetOperationSigningPublicKey`, `WebAuthNPluginGetUserVerificationPublicKey`, `WebAuthNPluginFreePublicKeyResponse` | header; sample |
| `WebAuthNPluginPerformUserVerification`, `WebAuthNPluginFreeUserVerificationResponse`, `WEBAUTHN_PLUGIN_USER_VERIFICATION_REQUEST` (version 1) | header; sample |
| `IPluginAuthenticator` IID `d26bcf6f-b54c-43ff-9f06-d5bf148625f7`, methods `MakeCredential`, `GetAssertion`, `CancelOperation`, `GetLockStatus` in that order, `WEBAUTHN_PLUGIN_OPERATION_REQUEST`, `_RESPONSE`, `WEBAUTHN_PLUGIN_CANCEL_OPERATION_REQUEST`, `PLUGIN_LOCK_STATUS` | `pluginauthenticator.h` |
| COM server registration, `runFullTrust`, `-PluginActivated` | sample's `Package.appxmanifest` |
| `BCrypt*` verification, RSA PSS with SHA-256 and a 32-byte salt | sample's `VerifySignatureHelper`; `windows` 0.62.2 source for the Rust signatures |
| HRESULT to DOM error mapping | `WebAuthNGetErrorName` comment in webauthn.h |

Not used: the `_2` functions (`WebAuthNPluginAddAuthenticator2` and others) need OS build 26100.8524 or later
(microsoft/webauthn README); `EXPERIMENTAL_` names (a different, older interface IID); `WebAuthNPluginAuthenticator*Credentials`
(autofill metadata, see below); `WebAuthNDecode*`/`WebAuthNEncode*` (the CBOR is read and written by `rightkit_passkeys::plugin::cbor`).

## What needs a signed MSIX and a Windows 11 device

None of this can be checked here. In the order a first device test should look at it:

* **A1** the request in `pbEncodedRequest` is the CTAP2 CBOR map; a leading command byte is also accepted.
* **A2** the response is the bare CTAP2 CBOR map with no status byte (`FRAMING` in `src/lib.rs` flips it).
* **A5** the OS signature is RSA-PSS (or ECDSA P-256) over SHA-256 of `pbEncodedRequest`, under the key
  `WebAuthNPluginGetOperationSigningPublicKey` returns. Any other key shape is refused, so a P-384 key would refuse every
  request.
* **A6** the user-verification result verifies over SHA-256 of the same request bytes under the user-verification key. The
  sample records but does not enforce this; this build refuses a result that does not verify.
* Registration without a plugin RP ID, without a logo, with an all-zero AAGUID and with the `authenticatorGetInfo` in
  `rightkit_passkeys::plugin::response::authenticator_info`: the sample registers with an AAGUID and a logo. Whether the OS accepts these is unknown.
* The hand-written struct layouts and vtable order against a real call (a wrong layout fails closed at the signature check).
* `GetLockStatus` answers locked when the engine says so; what the OS does with "locked" is untested.
* The provider and the engine finding each other: the engine admits only the signed, sibling provider
  (`crates/engine/src/owner.rs` enforces `rightkit_daemon::suite_peer_policy()`, currently macOS team `6KLGD3LLKF` and
  Windows Authenticode signer `Damned Ventures LLC`), so live testing requires an Authenticode-signed build.
* Packaging: the identity package, the embedded program manifest, signing, install, update and uninstall. Whether
  removing the package also removes the plugin registration is not documented; check that Settings no longer lists Ward.
* `CoInitializeSecurity` with a restrictive access list is not called (U10).

## Known gaps

* **R1** a cancel that arrives after the engine stored a new passkey leaves an unused passkey in the vault.
* No credential metadata is pushed to Windows (`WebAuthNPluginAuthenticatorAddCredentials`), so browser passkey autofill
  does not list Ward passkeys. Sign-in through the account chooser works.
* A request with more than one matching passkey is declined (`NTE_NOT_FOUND`), because the provider has no chooser yet.
* Extensions (PRF, hmac-secret, credProtect) are not supported and not claimed. Attestation is `none`.
* A new passkey reaches sync on the next pass, not at once; calls do not reset the vault's idle lock clock (both in
  `rightkit-vault-engine`, `src/passkey.rs`).
* Internationalised RP IDs are refused (the plugin and the engine accept plain ASCII host names only).

## Where the code is, and unsafe code

`rightkit_passkeys::plugin` holds the CTAP2 codec, the checks on the engine's answers and the ceremony order. Its `host`
module holds the idle exit, the OS buffer bounds, the key cache and the verification order, `daemon` the engine
connection, and `win` the COM server, the CNG signature check, the Windows Hello prompt, the `webauthn.dll` binding and
registration. This crate holds no unsafe code and takes the workspace lint table.
