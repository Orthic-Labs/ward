# Ward for Apple: AutoFill credential provider (W2-04)

macOS 14+ and iOS 17+ are the intended provider targets. This source is not proof of a working installed provider.

The native iOS host (`Ward-iOS`) is a thin SwiftUI assembly over `RightKitVaultProvider` (`WardVaultAssembly`, `WardRootView`, unlock, vault list/detail/create, generator, and AutoFill status; hub pairing, clean-device recovery, and sync await the `rightkit-vault-sync` FFI bridge). All vault view models, TOTP, biometric Keychain access (`.biometryCurrentSet`), and `ASCredentialIdentityStore` replacement live in `RightKitSwift`. `WardAutoFill-iOS` stays strictly read-only over the App Group store and hands off passkey registration (`RegistrationOnThisPath`) to the `Ward` host app. On macOS there is one product: the Tauri `Ward.app` (`com.orthiclabs.ward`).
The Xcode project can build a macOS provider extension but no standalone macOS application. The current Tauri
artifact does not contain that extension and must not advertise native macOS AutoFill. Xcode linking, signing and
device behaviour remain unqualified.

## Layout

| Path | What |
| --- | --- |
| `../crates/apple-ffi` | Rust static library the iOS path links (workspace member `ward-apple-ffi`): this app's vault layout over RightKit's `rightkit-vault-provider-ffi` |
| `Sources/WardProviderCore` | This app's configuration values. The provider logic, status table and item models are in `RightKitVaultProvider` (RightKitSwift) |
| `Sources/WardAppleGlue` | Thin SwiftUI assembly (`WardVaultAssembly`, `WardRootView`, `WardAutoFillStatusView`) and wording on `VaultProviderController` (`WardProviderController`) |
| `scripts/build-xcframework.sh` | Cross-compiles `ward-apple-ffi` (`aarch64-apple-ios`, `aarch64-apple-ios-sim`, `aarch64-apple-darwin`), checks ABI 5 `rkvp_*` symbols via `xcrun nm -gU`, builds `Artifacts/WardFFI.xcframework`, and runs `xcodegen generate` |
| `Extension/Shared` | The extension's principal class (one file, both platforms, strictly read-only on iOS) |
| `Extension/iOS`, `Extension/macOS` | `Info.plist` and entitlement templates for the extension targets |
| `App/iOS` | The iPhone/iPad host app's `Info.plist` and entitlements |
| `project.yml` | XcodeGen definition: iOS app + embedded iOS extension; separate macOS extension build target only |
| `../src-tauri` and `../right-release.config.json` | The only macOS app and its existing updater/installer identity |
## Design

### Why two paths, and why the vault copy exists at all

An app extension is launched by the system, cold, in its own process, for one request. On iOS there is no engine, and no other
process of ours is running. A fill needs the person verified, a key, the vault and a decision, inside a memory limit of a few
tens of megabytes. So:

* **iOS (and the fallback on macOS): the vault copy.** The host app writes the sealed vault file (`Vault::to_bytes`, ciphertext
  only) into the App Group container and keeps the Account Root Key (`Vault::export_root_key`) in the Keychain behind biometry.
  The extension reads the key (that read verifies the person, now, with a fresh `LAContext` that cannot reuse an earlier check),
  passes it to the Rust static library, which opens the file and answers. Every call opens the vault, does one thing and closes
  it. **No password KDF runs in the extension**: Argon2id would exceed the memory limit, which is why the key is the unwrapped
  *root* key and not the password plus Secret Key; the app does the Argon2id once, at unlock.
* **macOS engine-first design (not wired).** The engine holds the unlocked vault and the keys; asking it means no second copy of
  the key is needed for that request, and a new passkey is written by the vault's one writer. The extension verifies the person
  (Touch ID or the account password), then calls the same `ward-passkey` service the Windows provider uses
  (`vault.passkey.status`, `.get`, `.create`), and checks every answer itself before releasing it. When the engine is not
  running or is locked, the request falls to the vault copy, so the extension still works cold on a Mac. A refusal is never
  retried on the other path (`FallbackBackend`).
* **One writer.** The vault copy is read-only for the extension and the C ABI never writes the file; the app writes it
  atomically. So a passkey is *created* only where the writer is: on a Mac through the engine; on iOS the extension answers
  "open Ward" (`registrationOnThisPath`). A second writer would lose updates to a stale copy. For the same reason a
  device-bound passkey (signature counter must be stored) is refused by the vault copy; Ward creates synced passkeys
  (backup eligible, counter always 0), which is what the vault copy can sign.

### What happens on a fill

1. The system calls `prepareInterfaceToProvideCredential(for:)`. (`provideCredentialWithoutUserInteraction(for:)` always answers
   `userInteractionRequired`: a fill needs a fresh biometric, which needs UI.)
2. The backend verifies the person: iOS vault copy, the biometric read of the root key; macOS engine, `LocalAuthenticationVerifier`.
   Nothing is prompted when there is nothing to open (no vault copy, no key: "open Ward").
3. **Native verification in Rust** (RightKit's `rightkit-vault-provider`):
   * password: the item is a login, not in the reserved agent collection, its saved origins contain the requested service
     **exactly** (`rightkit-password-vault` `fills_on`: https only, no subdomain, suffix or registrable-domain match), and its
     user name equals the identity's. Otherwise nothing is released.
   * passkey: `rightkit-passkeys` validates the relying party (syntax, no IP, no single label, no public suffix), compares it
     with the credential's own, and sets UP and UV only from the proof; the C ABI refuses unless `user_verified == 1`, which the
     Swift side passes only after the biometric read in that same call.
4. **Native verification in Swift** (`VerifiedBackend`, wraps every backend; the controller holds nothing else): the authenticator
   data must bind to the relying party the system named (SHA-256 of the RP ID), report UP and UV, and carry credential data
   exactly for a creation; the credential and user handle must be the ones chosen; the signature must be DER ECDSA. A wrong
   answer that looks right is a refusal. Same rules as the Windows provider's `check_auth_data`. For a creation,
   `VerifiedBackend` checks only the request: the engine backend, which holds the authenticator data, refuses another
   relying party, an attested credential id other than the returned one, and a non-zero AAGUID, and refuses algorithms
   without ES256 (-7) before anyone is prompted. `VaultWriter.createPasskey` (the app's own write) does not repeat these
   checks on the Rust core's answer.
5. Only then `completeRequest` / `completeAssertionRequest` / `completeRegistrationRequest`.

### Identity-store sync (`IdentitySync.swift`, `ProviderSyncHost.swift` in `RightKitVaultProvider`)

The host calls `ProviderSyncHost` when the vault unlocks, saves, deletes or syncs: it refreshes the vault copy and the Keychain
key, then **replaces** the whole `ASCredentialIdentityStore` content with the current listing (atomic; no diff state). Rules:

* source unreadable: the store is left alone (stale entries fail closed at fill, because the vault refuses an unknown record);
* extension switched off in Settings: nothing is written;
* sign-out, vault removal, invalidated root key: **clear** (and a failed clear is reported, not swallowed);
* lock: clears only under `IdentityClearPolicy.onEveryLock`. Default keeps them: on iOS every fill carries its own biometric
  check and the app is "locked" almost always, so clearing on lock would empty the QuickType bar. The store holds names,
  domains, relying parties, credential ids and user handles; never a password or a private key. Choose `onEveryLock` if account
  names must not be visible to the system while locked;
* a passkey the vault copy cannot sign (device-bound) is not offered;
* the extension removes an identity it found stale (`credentialIdentityNotFound`);
* a refresh that started before a lock, a sign-out or an invalidated key sets no session key and
  writes no identities after it, also when the lock keeps the identities. A clear lands after a replace that was already being written.

## Build and qualification

1. **Use one RightKit candidate for both languages.** Pin the Swift manifest and resolution plus the Rust provider
   and provider-FFI versions and Cargo lock together. The current published Swift 0.13.2 and Rust 0.1.0 pins are
   not evidence of ABI 4. Do not claim the bounded path using old pins, and do not mix an ABI 4 Swift overlay with
   an ABI 3 archive.
2. Gate-build ward-apple-ffi release archives for iOS device arm64, iOS simulator arm64 (include x86_64 if
   supported), and macOS arm64 and x86_64. Combine architectures of each platform separately when needed, never
   device and simulator in one archive. Check each archive exports `_rkvp_password_fill_at` with `xcrun nm -gU`.
   Package the three platform archives via `xcodebuild -create-xcframework -library <ios> -library <simulator>
   -library <macos> -output Artifacts/WardFFI.xcframework` from this directory. The header comes from the
   resolved RightKitSwift package; the XCFramework is static and linked, not embedded. Keep generated artifacts
   out of source control.
3. Run `xcodegen generate` in `apple/`. XcodeGen references the checked-in Info.plists and entitlements without
   rewriting them. Build `Ward-iOS` for a supported destination; it embeds only `WardAutoFill-iOS`. The Mac
   target `WardAutoFill-macOS` is an extension, not an installable app. Set host/extension versions to the same
   release candidate values before packaging.
4. Provision host and extension for team `6KLGD3LLKF` with the scopes below. Inspect the signed bundles and their
   actual entitlements, including prefix, App Group, shared Keychain group and the embedded extension, before
   touching a real phone. Deny qualification if any profile/identifier is missing or mismatched. Use a disposable
   test vault and production-style signed packages for the matrix below; no simulator or syntax result substitutes
   for a real-device AutoFill and biometric test.

## macOS integration acceptance (not in the current build)

- Keep the existing Tauri bundle identifier and updater lineage. Do not ship, install or register a second
  `Ward.app` with that identity. The future signed provider belongs under the existing bundle's
  `Contents/PlugIns`, not `Contents/Resources` or a download the user must install separately.
- Implement the macOS provider data source in the one supported host before embedding it. A signed bundle
  containing an empty provider is not a usable integration. The current extension's engine location is
  disabled, the running engine is not qualified to admit this nested executable, and the Tauri host does not
  write an enrolled App Group provider copy. Do not loosen admission to any same-team binary to make it work.
- In the shared RightKit release pipeline, require the exact nested extension and matching provider ABI,
  architectures, release versions and provisioned groups, then sign nested code before the outer app.
  Produce the updater archive and DMG from that final app, not before insertion. Verify the signed outer and
  nested artifacts, notarization and update with the stable app ID. Until that passes there is no Mac packaging
  hook in this repository to stage the extension or inject its host entitlements.
- Qualify on an isolated synthetic profile: stock Safari provider discovery, sign-in via the OS sheet and
  owner verification, declined verification, wrong origin/item refusal, locked/restarted app, update and
  uninstall. Separate proof for mobile, desktop Chrome and the macOS native provider.

## Tauri close and reopen

Desktop close still quits. The shared shell has destroy/recreate modes, but enabling one would deliberately
change whether the owner process, sidecar and authorization state live after closing the last window. Do not
claim a memory improvement by changing this flag alone. Qualify an installed test candidate on Mac and Dell:
open the real UI and reveal a synthetic item, close, confirm no stale renderer or pending raw reveal survives,
reopen from Dock/tray or second launch and prove the current vault/lock state and normal search. Verify explicit
Quit terminates the shell and engine. Compare renderer/engine process trees and memory before close, while
closed and after reopen across repeated cycles, with distinct reporting for the renderer and the retained engine.

## Signing and entitlements

| Need | Where | Notes |
| --- | --- | --- |
| `com.apple.developer.authentication-services.autofill-credential-provider` = true | extension and host app (templates have it on both) | Which target strictly needs it, I am not certain; having it on both is harmless. It is a capability granted by the developer portal. |
| App Group | app and extension | iOS `group.<id>`; macOS `<TEAMID>.group.<id>`. Must be the same string as `ProviderConfiguration.appGroupID`. |
| Keychain access group | app and extension | `$(AppIdentifierPrefix)<shared name>`; resolved form in `ProviderConfiguration.keychainAccessGroup` (`<TEAMID>.<shared name>`). |
| App Sandbox | macOS extension (required for extensions) | The macOS app may be sandboxed or Developer ID; an unsandboxed app still needs the group and keychain entitlements from a provisioning profile. |
| `NSFaceIDUsageDescription` | iOS extension and app Info.plist | Without it Face ID evaluation fails. |
| Signed with one team | app, extension, engine, helper | The engine admits a caller only if it is signed by the Ward owner identity (`crates/engine/src/owner.rs`, still unset). |

## C ABI

The calls, status codes and buffer and thread rules are in `rightkit_vault_provider_ffi.h`, the header of RightKit's
`rightkit-vault-provider-ffi` crate (ABI version 5 for the bounded password and indexed-chooser path, `rkvp_*` names). The Swift side is `VaultCopyFFI` in RightKitSwift's
`RightKitVaultProviderFFI` product (`RightKitSwift 0.14.0`). `crates/apple-ffi` states this app's `Layout` with `export_layout_abi!`, which defines
`rkvp_vault_open`, `rkvp_save_login`, `rkvp_passkey_create`, `rkvp_password_fill_at` and `rkvp_password_candidates_at` in this app's static library. Note: `VaultCopyFFI.indexedPasswordCandidates` is not yet tested in Ward — prove it in the iOS/macOS provider inside the verified session before relying on it.

Swift writes (host app only): RightKitVaultProvider's `VaultWriter` over `VaultCopyFFI`. A save or a create takes the root key after a
fresh verification and holds no vault handle, so the thread is never one that the ABI would refuse. A save origin and a
create origin must be a `PlatformVerifiedOrigin`, which the platform reported; the host app has no such source yet.

The hand-written unsafe code is in the RightKit crate. `crates/apple-ffi` keeps its own lint table (without
`unsafe_code = "forbid"`) because `export_layout_abi!` expands to unsafe exported functions there.

## Apple APIs used, and how sure I am

High: written from memory of the documented signature, and (marked R) also used by RightKitSwift's own
`RightKitCredentialProvider`. Medium: believed right, check at first build. Low: not used; marked as a seam instead.

| API | Confidence |
| --- | --- |
| `ASCredentialProviderViewController`, `extensionContext`, `cancelRequest(withError:)`, `ASExtensionErrorDomain`, `ASExtensionError.Code` `.failed .userCanceled .userInteractionRequired .credentialIdentityNotFound` | High (R for the first four) |
| `provideCredentialWithoutUserInteraction(for: any ASCredentialRequest)`, `prepareInterfaceToProvideCredential(for:)`, `prepareInterface(forPasskeyRegistration:)` (iOS 17, macOS 14) | High (R) |
| `prepareCredentialList(for: [ASCredentialServiceIdentifier])` (iOS 12) | High |
| `ASPasskeyCredentialRequest` (`clientDataHash`, `credentialIdentity`, `supportedAlgorithms`), `ASPasskeyCredentialIdentity` (`relyingPartyIdentifier`, `userName`, `credentialID`, `userHandle`, `recordIdentifier`) | High (R for the first two members) |
| `ASPasskeyAssertionCredential(userHandle:relyingParty:signature:clientDataHash:authenticatorData:credentialID:)`, `ASPasskeyRegistrationCredential(relyingParty:clientDataHash:credentialID:attestationObject:)`, `completeAssertionRequest(using:)`, `completeRegistrationRequest(using:)` | High (R) |
| `ASPasswordCredential(user:password:)`, `completeRequest(withSelectedCredential:completionHandler:)`, `ASPasswordCredentialIdentity(serviceIdentifier:user:recordIdentifier:)`, `ASCredentialServiceIdentifier(identifier:type:)` with `.domain` / `.URL` | High |
| `ASCredentialIdentityStore.shared`, `getState(_:)` / `isEnabled`, `removeAllCredentialIdentities(_:)` | High |
| `replaceCredentialIdentityEntries(_:completion:)`, `removeCredentialIdentityEntries(_:completion:)` over `[any ASCredentialIdentity]` (iOS 17 / macOS 14) | Medium: the iOS 17 names that accept passkey identities; the completion-handler forms are used on purpose |
| `ASCOSEAlgorithmIdentifier.rawValue` as the COSE number | Medium |
| `credentialRequest.credentialIdentity` on the `ASCredentialRequest` protocol | Medium-high |
| Info.plist: `NSExtensionPointIdentifier` `com.apple.authentication-services-credential-provider-ui`, `ASCredentialProviderExtensionCapabilities` `ProvidesPasswords` / `ProvidesPasskeys` | High |
| Entitlement `com.apple.developer.authentication-services.autofill-credential-provider` | High that it exists; target placement unsure |
| `LAContext` (`canEvaluatePolicy`, `evaluatePolicy`, `.deviceOwnerAuthenticationWithBiometrics`, `LAError.userCancel`), `kSecUseAuthenticationContext` use through `SecretsStore.get(_:context:)` | High |
| `SecretsStore`, `OwnerKey.makeContext`, `UserVerification.verify`, `AppGroupConfiguration`: RightKitSwift 0.9.8 | Read from source |
| `AttachedEngine(...)` as a client of the `ward-passkey` service | **Seam**, unverified |
| `prepareCredentialList(for:requestParameters:)` (passkey list, iOS 17) | **Not used**: unsure of the exact signature. Passkeys are offered from the identity store |
| `ASSettingsHelper`, `prepareInterfaceForExtensionConfiguration`, exclude list on `ASPasskeyCredentialRequest`, iOS 18 one-time-code requests | **Not used** |

## Decisions for the integration owner

1. **`.biometryCurrentSet` is now supported through `RightKitCredentials`** (`SecretsPresencePolicy.biometryCurrentSet` via `SecretsStore.set(_:_:policy:accessibility:)`), and `RightKitRootKeyStore` defaults to `.biometryCurrentSet`, matching `VaultCopyEnrollment`'s default `minimumProtection: .biometryCurrentSet`. Callers targeting a passcode-fallback policy may still explicitly opt in to `desiredProtection: .userPresenceWithBiometricGate`.
2. **macOS engine path needs engine changes I may not make here.** (a) `admit()` in `rightkit-vault-engine` (`src/passkey.rs`) accepts only
   the owner-signed `ward-passkey-provider` executable beside the engine; the AutoFill extension is another executable, so
   today the engine refuses it. Either a bundled helper with that name relays for the extension (XPC), or `admit` learns an
   Apple team-id rule. (b) The service has no password method, and `vault.passkey.list` withholds the user handle, so a Mac
   cannot list identities or fill passwords through it. Until methods exist, the Mac uses the vault copy for those, and
   `CredentialProviderViewController.engineLocation` is nil (engine path off).
3. **Sandbox.** A sandboxed Mac extension may not reach the engine's Unix socket outside its container. Options: a Mach service
   named under the App Group (needs verifying), a temporary-exception entitlement, or the helper in 2(a).
4. **The host writes the vault copy.** `ProviderSyncHost` needs `Vault::to_bytes` and `Vault::export_root_key` from the app's own
   core, and on a Mac with a Tauri host, a small native helper to run it; neither is written. The C ABI is read-only on purpose.
5. **Lint table.** `crates/apple-ffi` has a table of its own (see above); the scanner may require an exception.
6. The pinned Swift and Rust releases must be updated together for ABI 4. The Swift package currently uses Swift 5 language mode.

## What must be verified on real devices

In the order a first test should look at it.

1. The Rust library builds for `aarch64-apple-ios`, links into the extension and stays under the extension's memory limit with a
   realistic vault (thousands of items). `rightkit-fs` and `getrandom` on iOS targets are assumed, not checked.
2. The extension is offered in Settings > Passwords > AutoFill, and a login suggestion appears in Safari and in a native app
   after `ProviderSyncHost.vaultUnlocked`. Whether the system matches a `.domain` identity to a page on a subdomain, and a
   `.URL` identity with a port, the way the exact-origin rule expects.
3. A fill end to end: Face ID prompt shows over the extension UI, the password is filled, a wrong origin or user is refused.
4. A passkey sign-in on a test site (webauthn.io): the identity sheet lists the Ward passkey, the assertion verifies at
   the relying party (authenticator data, flags UP/UV/BE, DER signature, user handle).
5. **Biometric behaviour:** the root-key read prompts every time (`reuseDuration 0`), a cancelled prompt cancels the request, a
   changed enrolled biometry or a removed passcode ends in "open Ward", and a device with no biometrics gets a clear message.
6. The shared Keychain item is readable by the extension and not by anything else; the App Group container holds only the
   sealed file; backup exclusion works.
7. Identity-store behaviour: replace is atomic, `isEnabled` is false until the person turns the extension on, clear on
   sign-out empties the system list, a stale identity is removed after a failed fill.
8. macOS: the passkey path through the engine (once 2 and 3 above are decided), the fallback to the vault copy when the engine is
   down, passkey creation through the engine, and Touch ID / password prompts inside the extension popover.
9. The embedded SwiftUI interface (status, candidate list, "open Ward") lays out in the iOS sheet and the macOS popover.
10. Release builds: hardened runtime, notarisation, and that the extension is launched from the installed app bundle.

## Known gaps

* Passkey creation on iOS is not supported (answers "open Ward"); on macOS it needs the engine path.
* No passkey picker for requests the identity store did not narrow; no excluded-credential list; no one-time codes.
* Device-bound passkeys cannot be used on the vault copy.
* Internationalised domains are matched in punycode form only: an `xn--` host that passes the vault's label checks is
  accepted (`ServiceOrigin`); a raw non-ASCII host is refused, so a login whose saved origin is written that way is left out
  of the identity store and the candidate list.
* `userVerification: discouraged` is not honoured: verification is always required.
* The password and passkey secrets pass through Swift `String`/`Data` values the runtime does not zero; the Rust buffers are zeroed.
