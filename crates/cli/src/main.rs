//! `ward-cli`: the Ward command line. A thin client of the vault broker that `ward-engine` hosts.
//!
//!   ward-cli status
//!   ward-cli lock
//!   ward-cli generate [--length N] [--no-symbols]
//!   ward-cli completions <bash|zsh|fish|powershell>
//!   ward-cli agent|request|grant|proxy|token|run|fill|log ...   (see `rightkit_vault_cli::agent`)
//!
//! The program is `rightkit_vault_cli::run_cli`; these are Ward's names, commands and words.
//!
//! The CLI cannot request item metadata or stored credentials. Open Ward to find and intentionally reveal an
//! item. An agent in a shell asks for a grant and uses it through the agent commands, signed with its own key.
use std::ffi::OsString;
use std::process::ExitCode;

use rightkit_vault_cli::agent::{self, AgentCli};
use rightkit_vault_cli::{run_cli, Cli};
use ward_cli::{agents_dir, is_agent_line, SCHEME, WORDS};
use ward_protocol::{app_suite, vault_service, ENGINE_NAME, VAULT_AGENT_APP, VAULT_CLI_APP};

pub fn main() -> ExitCode {
    let cli = Cli {
        app: VAULT_CLI_APP,
        scheme: SCHEME,
        commands: WORDS,
        engine: ENGINE_NAME,
        service: &vault_service(),
        suite: &|| app_suite().ok(),
        waiting: "Waiting for approval in Ward.",
    };
    let args: Vec<OsString> = std::env::args_os().skip(1).collect();
    if !is_agent_line(&args) {
        return run_cli(&cli, args);
    }
    let parsed = args
        .into_iter()
        .map(|arg| arg.into_string().ok())
        .collect::<Option<Vec<String>>>()
        .and_then(|args| agent::parse(&args));
    let Some(invocation) = parsed else {
        // The same refusal as any other line that is not a command.
        return run_cli(&cli, [OsString::from("invalid")]);
    };
    let agents = AgentCli {
        name: VAULT_CLI_APP,
        engine: ENGINE_NAME,
        service: &vault_service(),
        agent_app: VAULT_AGENT_APP,
        suite: &|| app_suite().ok(),
        agents_dir: agents_dir(|name| std::env::var_os(name)),
    };
    ExitCode::from(agent::run(&agents, &invocation))
}
