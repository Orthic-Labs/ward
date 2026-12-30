//! Ward Windows 11 passkey provider (W2-03): a third-party passkey plugin authenticator.
//!
//! Windows 11 lets a password manager register as a passkey provider. The OS then activates the provider's
//! out-of-process COM server and calls `IPluginAuthenticator::MakeCredential`, `GetAssertion` and
//! `CancelOperation` with CTAP2 CBOR requests the OS has already matched to the calling site or app.
//!
//! What this crate is, and is not:
//!
//! * It holds **no vault key, no passkey private key and no stored credential**. Listing, creation and signing happen
//!   in the engine, over the engine's passkey endpoint (service `ward-passkey`, app label `ward-passkey`, see
//!   `engine.rs` for the wire contract), where `rightkit-passkeys` runs the origin, relying-party and flag rules.
//! * It decides, in order: is this request really the OS's (signature), is it well formed and supported, does the
//!   engine have exactly one matching credential, did Windows verify the person for this very request. Only then
//!   does it ask the engine to create or sign, and it checks the engine's answer against the request before
//!   returning it.
//! * The ceremonies, the rules of the host process, the engine connection and the Windows glue (COM, CNG signature
//!   verification, the run-time bound plugin API, registration) are `rightkit_passkeys::plugin`. This crate holds what
//!   is Ward's own: the class id, names, engine values and wording. On other platforms the binary is a stub.
//!
//! Build status: an earlier version passed 16/16 Gate workspaces on macOS and Windows (`7a40eab4`). The current one has
//! not been linked on Windows, packaged, signed or run on a Windows 11 `>= 10.0.26100.6725` device; the README lists every API shape
//! and platform behaviour to confirm on hardware.

#![forbid(unsafe_code)]
#![deny(clippy::indexing_slicing)]

use std::time::Duration;

use rightkit_passkeys::plugin::host::{clsid_from_text, ProviderCommand, ProviderInvocation};
use rightkit_passkeys::plugin::response::ResponseFraming;

pub mod engine;

/// The name shown in Settings and in the passkey chooser.
pub const DISPLAY_NAME: &str = "Ward";

/// How long the server waits with nothing to do before it exits.
pub const IDLE_EXIT: Duration = Duration::from_secs(60);

/// The response framing this build uses. One place to flip after the first device test (ASSUMPTION A2 in the package).
pub const FRAMING: ResponseFraming = ResponseFraming::Bare;

/// The plugin's COM class id. Generated for this crate. It must be the same in the MSIX manifest
/// (`packaging/windows/AppxManifest.xml`), in the registration call and in
/// `CoRegisterClassObject`. Never reuse it for another component.
pub const CLSID_TEXT: &str = "7c3e9a52-5b1d-4f0e-9a64-3d2b8e1f6c07";
/// The numeric form of [`CLSID_TEXT`], read from it so the two name one class.
pub const CLSID_U128: u128 = clsid_from_text(CLSID_TEXT);

/// Minimum Windows 11 build exposing the WebAuthn plugin authenticator API. The identity package itself installs on
/// older builds (`packaging/windows/AppxManifest.xml`); the provider says "unsupported" there.
pub const MIN_WINDOWS_BUILD_TEXT: &str = "10.0.26100.6725";

/// What to say when asked to remove the registration.
pub const UNREGISTER_REFUSED: &str = "Ward does not remove its passkey registration on request, because any program on this PC could ask. To stop using Ward for passkeys, switch it off in Settings > Accounts > Passkeys > Advanced options, or uninstall Ward.";

/// Whether these arguments ask to remove the registration, which this program never does (finding S24): it cannot tell
/// its owner from any other program that starts it. Read with the same parser that runs the commands, so no spelling
/// gets past one and not the other. `--register` and `--status` change nothing that is in use.
pub fn asks_to_unregister<'a>(args: impl IntoIterator<Item = &'a str>) -> bool {
    ProviderInvocation::parse(args).command == ProviderCommand::Unregister
}

/// Whether these arguments ask to give Windows the vault's passkey list again: exactly `--sync`. Ward runs it after it
/// changes a passkey itself, or after an unlock. It shows nothing and raises no prompt; a locked vault changes nothing.
pub fn asks_to_sync<'a>(args: impl IntoIterator<Item = &'a str>) -> bool {
    args.into_iter().eq(["--sync"])
}

#[cfg(test)]
mod tests {
    use super::*;

    // rk-test: pure
    #[test]
    fn every_way_of_asking_to_unregister_is_refused() {
        for args in [
            &["--unregister"][..],
            &["--unregister", "--quiet"],
            &["--unregister", "--json"],
            &["--quiet", "--unregister"],
        ] {
            assert!(asks_to_unregister(args.iter().copied()), "{args:?}");
        }
        for args in [
            &[][..],
            &["--register"],
            &["--status", "--json"],
            &["-PluginActivated", "--unregister"],
        ] {
            assert!(!asks_to_unregister(args.iter().copied()), "{args:?}");
        }
    }

    // rk-test: pure
    #[test]
    fn only_the_bare_switch_asks_to_sync() {
        assert!(asks_to_sync(["--sync"]));
        for args in [
            &[][..],
            &["--sync", "--quiet"],
            &["-PluginActivated", "--sync"],
        ] {
            assert!(!asks_to_sync(args.iter().copied()), "{args:?}");
        }
    }

    // rk-test: pure
    #[test]
    fn provider_identity_constants_are_pinned() {
        assert_eq!(DISPLAY_NAME, "Ward");
        assert_eq!(IDLE_EXIT, Duration::from_secs(60));
        assert_eq!(FRAMING, ResponseFraming::Bare);
        assert_eq!(CLSID_TEXT, "7c3e9a52-5b1d-4f0e-9a64-3d2b8e1f6c07");
        assert_eq!(CLSID_U128, 0x7c3e_9a52_5b1d_4f0e_9a64_3d2b_8e1f_6c07);
        assert_eq!(MIN_WINDOWS_BUILD_TEXT, "10.0.26100.6725");
    }
}
