//! `ward-mcp`: the Ward MCP server for coding agents (Claude Code, Codex). A thin client of the engine's agent
//! endpoint.
//!
//!   ward-mcp --principal <id> [--harness <name>] [--key <file>] [--broker <state-dir>]
//!
//! The program is `rightkit_vault_mcp::run_program`; these are Ward's names. It holds no credential and has no way
//! to read one: every tool is one engine call on the agent endpoint, `hello` label `ward-agent`, which may call agent
//! methods and nothing else. The principal is a claim; the engine binds it to this executable's OS identity and to the
//! owner's pairing, or refuses. `--key` names the agent's own key file: every request after `hello` is signed with it,
//! which is what tells two agents run by this one program apart. The broker pairs by OS identity and OIDC token and
//! needs no key.
//!
//! On a workload machine (W4-08) the host is the workload broker instead of the desktop engine: `--broker` names the
//! broker's state directory (the `--state-dir` of `ward-broker run`), and the OS must identify the `ward-broker` installed
//! beside this program before any byte is sent. The broker serves the same agent methods; see `docs/WORKLOAD_BROKER.md`.

use std::process::ExitCode;

use rightkit_vault_mcp::{run_program, Program};
use ward_protocol::{app_suite, vault_service, ENGINE_NAME, MCP_SERVER_NAME, VAULT_AGENT_APP};

/// The workload broker's executable, installed beside this program on a workload machine.
const BROKER_NAME: &str = "ward-broker";

fn main() -> ExitCode {
    let program = Program {
        name: "ward-mcp",
        server_name: MCP_SERVER_NAME,
        service: &vault_service(),
        app: VAULT_AGENT_APP,
        engine: ENGINE_NAME,
        broker: Some(BROKER_NAME),
        suite: &|| app_suite().map_err(|_| "the Ward suite could not be resolved".to_string()),
    };
    run_program(&program, std::env::args_os().skip(1))
}
