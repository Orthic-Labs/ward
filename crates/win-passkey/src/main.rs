//! `ward-passkey-provider`: the Ward Windows 11 passkey provider.
//!
//!   ward-passkey-provider -PluginActivated   what the OS runs to activate the COM server (see the MSIX manifest)
//!   ward-passkey-provider --register         register with Windows (needs the package identity)
//!   ward-passkey-provider --unregister       refused: any program could ask (finding S24)
//!   ward-passkey-provider --sync             give Windows the vault's passkey list again; silent, exit code only
//!   ward-passkey-provider --status           say whether the person switched the provider on in Settings
//!
//! On Windows the binary is a GUI-subsystem program: the OS starts it as a COM server and must not open a console, so
//! the commands report in a message box and in the exit code (0 done, 1 refused or failed, 2 usage, 3 not
//! supported by this Windows build). Anywhere else it builds as a stub that does nothing and exits 2.

#![forbid(unsafe_code)]
#![deny(clippy::indexing_slicing)]
#![cfg_attr(windows, windows_subsystem = "windows")]

#[cfg(windows)]
mod windows_main {
    use std::process::ExitCode;

    use rightkit_passkeys::plugin::engine::Engine;
    use rightkit_passkeys::plugin::host::{PluginState, RegisterError};
    use rightkit_passkeys::plugin::win::{
        run_provider, show_notice, sync_passkeys, Provider, ServerOptions,
    };
    use ward_win_passkey::engine::{engine, METHODS};
    use ward_win_passkey::{
        asks_to_sync, asks_to_unregister, CLSID_U128, DISPLAY_NAME, FRAMING, IDLE_EXIT,
        MIN_WINDOWS_BUILD_TEXT, UNREGISTER_REFUSED,
    };

    const TITLE: &str = "Ward passkey provider";

    const SETTINGS_PATH: &str = "Settings > Accounts > Passkeys > Advanced options";

    fn failure_text(error: RegisterError) -> String {
        match error {
            RegisterError::Unsupported => format!(
                "This version of Windows does not offer the passkey plugin API. It needs Windows 11 24H2 or 25H2 (build {MIN_WINDOWS_BUILD_TEXT} or later)."
            ),
            RegisterError::Refused(hr) => format!(
                "Windows refused the request (0x{:08X}). Run this command from the folder Ward is installed in. It also fails when Ward is already registered.",
                hr as u32
            ),
            RegisterError::BadResult => {
                "Windows answered in a way this program does not understand.".to_string()
            }
        }
    }

    fn state_text(state: PluginState) -> String {
        match state {
            PluginState::Enabled => "Ward is switched on as a passkey provider.".to_string(),
            PluginState::Disabled => {
                format!("Ward is registered but switched off. Switch it on under {SETTINGS_PATH}.")
            }
        }
    }

    /// Says why nothing was removed, the way the caller asked to be told.
    fn refuse_unregister(args: &[&str]) -> ExitCode {
        if args.contains(&"--json") {
            println!("{{\"ok\":false,\"exit_code\":1,\"error\":\"unregister_refused\"}}");
        } else if args.contains(&"--quiet") {
            eprintln!("{UNREGISTER_REFUSED}");
        } else {
            show_notice(TITLE, UNREGISTER_REFUSED, true);
        }
        ExitCode::from(1)
    }

    /// The server does this itself when it starts and before it leaves; this is for changes made while it is not running.
    fn sync() -> ExitCode {
        match engine().map(|engine| sync_passkeys(CLSID_U128, &engine)) {
            Ok(Ok(_)) => ExitCode::SUCCESS,
            _ => ExitCode::from(1),
        }
    }

    pub fn run() -> ExitCode {
        let args: Vec<std::ffi::OsString> = std::env::args_os().skip(1).collect();
        // A word that is not Unicode matches no command; it parses as unknown, as it does in `run_provider`.
        let words: Vec<&str> = args
            .iter()
            .map(|arg| arg.to_str().unwrap_or("\0"))
            .collect();
        if asks_to_unregister(words.iter().copied()) {
            return refuse_unregister(&words);
        }
        if asks_to_sync(words.iter().copied()) {
            return sync();
        }
        let provider = Provider {
            server: ServerOptions {
                clsid: CLSID_U128,
                idle_exit: IDLE_EXIT,
                methods: METHODS,
                framing: FRAMING,
            },
            display_name: DISPLAY_NAME,
            engine: &|| engine().map(|engine| Box::new(engine) as Box<dyn Engine>),
            title: TITLE,
            failed: &failure_text,
            state: &state_text,
            // Never shown: the command that would is refused above.
            unregistered: "",
            usage: "Usage: ward-passkey-provider [--register | --status]",
        };
        run_provider(&provider, args)
    }
}

#[cfg(windows)]
fn main() -> std::process::ExitCode {
    windows_main::run()
}

#[cfg(not(windows))]
fn main() -> std::process::ExitCode {
    eprintln!("ward-passkey-provider: the passkey provider is Windows-only; nothing to do on this platform.");
    std::process::ExitCode::from(2)
}
