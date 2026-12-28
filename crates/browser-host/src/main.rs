//! The native-messaging host executable. The browser starts it; it speaks frames on stdin and stdout and nothing else.
//! The program itself is [`rightkit_vault_native_host::run_host`]; this file only names the Ward layout.
//!
//! `rightkit-vault-native-host register …` is the one other use: a package or an install script connects the browsers
//! with explicit extension ids. A browser's first argument is an extension origin or a manifest path, never that word.
use std::process::ExitCode;

use rightkit_vault_native_host::register::command_line::{self, LockdownNames, Registration};
use rightkit_vault_native_host::{run_host, HostProfile, ManifestFolder, LOCKDOWN};
use ward_protocol::{BROWSER_APP, BROWSER_HOST_ID, ENGINE_NAME, VAULT_EXTENSION_APP};

fn main() -> ExitCode {
    let mut args = std::env::args_os().skip(1);
    if args.next().is_some_and(|first| first == "register") {
        // The same names as `extension/native-host-manifests/`.
        return command_line::run(
            &Registration {
                host_name: BROWSER_HOST_ID,
                description: "Ward native messaging host",
                lockdown: Some(LockdownNames {
                    service: &ward_protocol::browser_service(),
                    app: BROWSER_APP,
                    method: LOCKDOWN,
                }),
            },
            args,
        );
    }
    // A packaged macOS app keeps the host manifests in its bundle's Resources, which its signature seals.
    let service = ward_protocol::vault_service();
    run_host(&HostProfile {
        host_name: BROWSER_HOST_ID,
        service: &service,
        app: VAULT_EXTENSION_APP,
        engine_name: ENGINE_NAME,
        manifest_folder: ManifestFolder::MacBundle,
    })
}
