//! `rp`: the RightPass command line. A thin client of the vault broker that `rightpass-engine` hosts.
//!
//!   rp status
//!   rp lock
//!   rp list [--query Q]
//!   rp match <url-or-origin>
//!   rp generate [--length N] [--no-symbols]
//!   rp read <rp://[collection/]item/field>
//!   rp totp <item> | rp totp <collection>/<item>
//!   rp run [--env-file <path>] -- <program> [args...]
//!   rp inject --in <path> [--out <path> [--force]]
//!   rp completions <bash|zsh|fish|powershell>
//!
//! The program is `rightkit_vault_cli::run_cli`; these are RightPass's names, commands and words.
//!
//! Only the broker's CLI methods are reachable: there is no unlock, save or delete, and no secret without the owner's
//! approval in the RightPass window.
use std::process::ExitCode;

use rightkit_vault_cli::{run_cli, Cli};
use rightpass_cli::{SCHEME, WORDS};
use rightpass_protocol::{app_suite, vault_service, ENGINE_NAME, VAULT_CLI_APP};

fn main() -> ExitCode {
    let cli = Cli {
        app: VAULT_CLI_APP,
        scheme: SCHEME,
        commands: WORDS,
        engine: ENGINE_NAME,
        service: &vault_service(),
        suite: &|| app_suite().ok(),
        waiting: "Waiting for approval in RightPass.",
    };
    run_cli(&cli, std::env::args_os().skip(1))
}
