//! The native-messaging host executable. The browser starts it; it speaks frames on stdin and stdout and nothing else.
//! The program itself is [`rightkit_vault_native_host::run_host`]; this file only names the RightPass layout.
use std::process::ExitCode;

use rightkit_vault_native_host::{run_host, HostProfile, ManifestFolder};
use rightpass_protocol::{ENGINE_NAME, VAULT_EXTENSION_APP};

fn main() -> ExitCode {
    // A packaged macOS app keeps the host manifests in its bundle's Resources, which its signature seals.
    let service = rightpass_protocol::vault_service();
    run_host(&HostProfile {
        service: &service,
        app: VAULT_EXTENSION_APP,
        engine_name: ENGINE_NAME,
        manifest_folder: ManifestFolder::MacBundle,
    })
}
