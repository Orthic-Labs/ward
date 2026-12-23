//! `rightpass-passkey-provider`: the RightPass Windows 11 passkey provider.
//!
//!   rightpass-passkey-provider -PluginActivated   what the OS runs to activate the COM server (see the MSIX manifest)
//!   rightpass-passkey-provider --register         register with Windows (needs the package identity)
//!   rightpass-passkey-provider --unregister       remove the registration
//!   rightpass-passkey-provider --status           say whether the person switched the provider on in Settings
//!
//! On Windows the binary is a GUI-subsystem program: the OS starts it as a COM server and must not open a console, so
//! the three commands report in a message box and in the exit code (0 done, 1 refused or failed, 2 usage, 3 not
//! supported by this Windows build). Anywhere else it builds as a stub that does nothing and exits 2.

#![forbid(unsafe_code)]
#![deny(clippy::indexing_slicing)]
#![cfg_attr(windows, windows_subsystem = "windows")]

#[cfg(windows)]
mod windows_main {
    use std::process::ExitCode;

    use rightkit_passkeys::plugin::engine::Engine;
    use rightkit_passkeys::plugin::host::{PluginState, RegisterError};
    use rightkit_passkeys::plugin::win::{run_provider, Provider, ServerOptions};
    use rightpass_win_passkey::engine::{engine, METHODS};
    use rightpass_win_passkey::{CLSID_U128, DISPLAY_NAME, FRAMING, IDLE_EXIT};

    const SETTINGS_PATH: &str = "Settings > Accounts > Passkeys > Advanced options";

    fn failure_text(error: RegisterError) -> String {
        match error {
            RegisterError::Unsupported => {
                "This version of Windows does not offer the passkey plugin API. It needs Windows 11 24H2 or 25H2 with a recent update."
                    .to_string()
            }
            RegisterError::Refused(hr) => format!(
                "Windows refused the request (0x{:08X}). The command must be started from the installed RightPass package, not from a loose copy of the program.",
                hr as u32
            ),
            RegisterError::BadResult => {
                "Windows answered in a way this program does not understand.".to_string()
            }
        }
    }

    fn state_text(state: PluginState) -> String {
        match state {
            PluginState::Enabled => "RightPass is switched on as a passkey provider.".to_string(),
            PluginState::Disabled => {
                format!(
                    "RightPass is registered but switched off. Switch it on under {SETTINGS_PATH}."
                )
            }
        }
    }

    pub fn run() -> ExitCode {
        let provider = Provider {
            server: ServerOptions {
                clsid: CLSID_U128,
                idle_exit: IDLE_EXIT,
                methods: METHODS,
                framing: FRAMING,
            },
            display_name: DISPLAY_NAME,
            engine: &|| engine().map(|engine| Box::new(engine) as Box<dyn Engine>),
            title: "RightPass passkey provider",
            failed: &failure_text,
            state: &state_text,
            unregistered: "RightPass is no longer registered as a passkey provider.",
            usage: "Usage: rightpass-passkey-provider [--register | --unregister | --status]",
        };
        run_provider(&provider, std::env::args_os().skip(1))
    }
}

#[cfg(windows)]
fn main() -> std::process::ExitCode {
    windows_main::run()
}

#[cfg(not(windows))]
fn main() -> std::process::ExitCode {
    eprintln!("rightpass-passkey-provider: the passkey provider is Windows-only; nothing to do on this platform.");
    std::process::ExitCode::from(2)
}
