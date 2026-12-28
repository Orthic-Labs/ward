//! `ward-cli`: the Ward command line. A thin client of the vault broker that `ward-engine` hosts.
//!
//!   ward-cli status
//!   ward-cli lock
//!   ward-cli generate [--length N] [--no-symbols]
//!   ward-cli completions <bash|zsh|fish|powershell>
//!
//! The program is `rightkit_vault_cli::run_cli`; these are Ward's names, commands and words.
//!
//! The CLI cannot request item metadata or stored credentials. Open Ward to find and intentionally reveal an
//! item. Agents ask to use a supported credential through the typed broker, not through the desktop CLI.
use std::process::ExitCode;

use rightkit_vault_cli::{run_cli, Cli};
use ward_cli::{SCHEME, WORDS};
use ward_protocol::{app_suite, vault_service, ENGINE_NAME, VAULT_CLI_APP};

fn main() -> ExitCode {
    let cli = Cli {
        app: VAULT_CLI_APP,
        scheme: SCHEME,
        commands: WORDS,
        engine: ENGINE_NAME,
        service: &vault_service(),
        suite: &|| app_suite().ok(),
        waiting: "Waiting for approval in Ward.",
    };
    run_cli(&cli, std::env::args_os().skip(1))
}
