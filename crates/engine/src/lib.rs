//! rightpass-engine: the engine sidecar AND the headless CLI, one command table served by rightkit-job-queue.
//!
//!   rightpass-engine [--stdio]                    serve rightkit-job-queue frames over stdio (the shell supervises it)
//!   rightpass-engine <words> [--input <json>]     one-shot CLI (rightkit-job-queue `run_cli`); JSON on stdout
//!   rightpass-engine contract [--json]            the app's CLI contract (M22): every tool with its effect and approval
//!
//! Failure: `{"error":{"code","message"}}` on stdout. Exit codes: 0 ok, 1 state not reached, 2 refused or bad
//! usage (an unknown command included), 3 no result known.
//!
//! The engine is `rightkit_vault_engine::assembly`; this crate gives it RightPass's names, files and signers.
//! The executables are thin: `main.rs` calls [`run`].
use rightkit_vault_engine::assembly::{
    self, BrokerNames, EngineConfig, SiblingNames, VaultConfig, VaultCredentials, VaultFiles,
};
use rightpass_protocol::{
    app_data_root, app_suite, credential_namespace_of, identity, ENGINE_NAME,
};

mod browsers;
mod contract;
pub mod owner;

/// Every name the engine runs under.
const ENGINE: EngineConfig = EngineConfig {
    name: ENGINE_NAME,
    version: env!("CARGO_PKG_VERSION"),
    usage: "usage: rightpass-engine [--stdio] | contract [--json] | doctor | --version",
    contract: contract::declaration,
    data_root: app_data_root,
    identity: || identity().name,
    browsers: browsers::commands,
    vault,
    notice: |message| eprintln!("{ENGINE_NAME}: {message}"),
};

/// The vault's files, credential namespaces, local services and file formats.
fn vault() -> Result<VaultConfig, String> {
    Ok(VaultConfig {
        suite: app_suite()?,
        // Client sync keeps its state file beside the vault file.
        files: VaultFiles::STANDARD,
        credentials: VaultCredentials {
            vault: credential_namespace_of("vault"),
            key_account: "secret-key",
            sync: credential_namespace_of("sync"),
            workload: credential_namespace_of("workload"),
        },
        broker: BrokerNames {
            service: rightpass_protocol::vault_service(),
            window_app: owner::WINDOW_APP,
            cli_app: owner::CLI_APP,
            agent_app: owner::AGENT_APP,
            extension_app: owner::EXTENSION_APP,
        },
        browser: SiblingNames {
            service: rightpass_protocol::browser_service(),
            app: rightpass_protocol::BROWSER_APP,
            program: rightpass_protocol::BROWSER_HOST_NAME,
        },
        passkeys: SiblingNames {
            service: rightpass_protocol::passkey_service(),
            app: rightpass_protocol::PASSKEY_APP,
            program: rightpass_protocol::PASSKEY_PROVIDER_NAME,
        },
        signers: owner::policy(),
        ssh_pipe_prefix: "rightpass",
        exporter: "RightPass",
        format_prefix: "rightpass",
    })
}

/// The whole program: the arguments decide between the sidecar and the one-shot CLI.
pub fn run(args: Vec<String>) {
    assembly::run(args, &ENGINE)
}

// The released engine entry never calls this; require the tester identity independently.
pub fn run_dev_record_store(args: Vec<String>) {
    if identity().name != "rightpass-dev" {
        eprintln!(
            "{ENGINE_NAME}: native record qualification requires the isolated tester identity"
        );
        std::process::exit(2);
    }
    assembly::run_dev_record_store(args, &ENGINE)
}
