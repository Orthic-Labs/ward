//! ward-engine: the engine sidecar AND the headless CLI, one command table served by rightkit-job-queue.
//!
//!   ward-engine [--stdio]                    serve rightkit-job-queue frames over stdio (the shell supervises it)
//!   ward-engine <words> [--input <json>]     one-shot CLI (rightkit-job-queue `run_cli`); JSON on stdout
//!   ward-engine contract [--json]            the app's CLI contract (M22): every tool with its effect and approval
//!
//! Failure: `{"error":{"code","message"}}` on stdout. Exit codes: 0 ok, 1 state not reached, 2 refused or bad
//! usage (an unknown command included), 3 no result known.
//!
//! The engine is `rightkit_vault_engine::assembly`; this crate gives it Ward's names, files and signers.
//! The executables are thin: `main.rs` calls [`run`].
use rightkit_vault_engine::assembly::{
    self, AutofillKeychain, BrokerNames, EngineConfig, SiblingNames, VaultConfig, VaultCredentials,
    VaultFiles,
};
use ward_protocol::{app_data_root, app_suite, credential_namespace_of, identity, ENGINE_NAME};

mod browsers;
mod contract;
pub mod owner;

/// Every name the engine runs under.
const ENGINE: EngineConfig = EngineConfig {
    name: ENGINE_NAME,
    version: env!("CARGO_PKG_VERSION"),
    usage: "usage: ward-engine [--stdio] | contract [--json] | doctor | --version",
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
            key_account: "device-key",
            sync: credential_namespace_of("sync"),
            workload: credential_namespace_of("workload"),
            browser: credential_namespace_of("browser"),
        },
        broker: BrokerNames {
            service: ward_protocol::vault_service(),
            window_app: owner::WINDOW_APP,
            cli_app: owner::CLI_APP,
            agent_app: owner::AGENT_APP,
            extension_app: owner::EXTENSION_APP,
        },
        browser: SiblingNames {
            service: ward_protocol::browser_service(),
            app: ward_protocol::BROWSER_APP,
            program: ward_protocol::BROWSER_HOST_NAME,
        },
        passkeys: SiblingNames {
            service: ward_protocol::passkey_service(),
            app: ward_protocol::PASSKEY_APP,
            program: ward_protocol::PASSKEY_PROVIDER_NAME,
        },
        signers: owner::policy(),
        // Contract C7 v1.1 (S14): installed signed builds verify the parent process code signature on --stdio.
        parent_signers: (identity() == &ward_protocol::INSTALLED).then(owner::policy),
        // The installed app only: a tester copy must not write into the installed app's group. The names are the ones
        // the AutoFill extension reads (`apple/Sources/WardProviderCore/ProviderConfiguration.swift`).
        autofill_copy: (identity() == &ward_protocol::INSTALLED).then_some((
            "6KLGD3LLKF.group.com.orthiclabs.ward",
            "autofill-vault.rkpv",
        )),
        // macOS only (ISS-14): sync the AutoFill root key into the shared App Group Data Protection Keychain.
        autofill_keychain: (identity() == &ward_protocol::INSTALLED).then_some(AutofillKeychain {
            access_group: "6KLGD3LLKF.com.orthiclabs.ward.shared",
            service: "com.orthiclabs.ward.autofill",
            account: "vault-root-key",
        }),
        // Windows only: the provider beside the engine reads the passkey list into Windows' own.
        passkey_sync: Some("ward-passkey-provider.exe"),
        ssh_pipe_prefix: "ward",
        exporter: "Ward",
        format_prefix: "ward",
    })
}

/// The whole program: the arguments decide between the sidecar and the one-shot CLI.
pub fn run(args: Vec<String>) {
    assembly::run(args, &ENGINE)
}
