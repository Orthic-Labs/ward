//! Shell <-> engine wire contract. The envelope (`hello`, `request`, `event`, `response`, and errors
//! that carry `retryable`) and the built-in `ping`/`doctor`/`shutdown` methods are rightkit-job-queue's
//! serve contract. This crate names the app's own methods and job kinds on top of it, and the one
//! private data root that the shell and the engine both resolve.
use std::path::PathBuf;

use rightkit_roots::mode::AppId;
use rightkit_roots::process::ProcessIdentity;
use rightkit_roots::Suite;

pub use rightkit_job_queue::{JobError, JobResult};
/// Which copy of the app this process is: everything it stores or serves is named from here, so two copies share no
/// vault, no credential store entry and no local service.
pub use rightkit_roots::process::Identity;

/// Engine name in the `hello` frame and in `doctor`.
pub const ENGINE_NAME: &str = "ward-engine";

/// The installed app.
pub const INSTALLED: Identity = Identity {
    app: AppId::new("ward"),
    name: "ward",
    engine: ENGINE_NAME,
    engine_args: &[],
};

static IDENTITY: ProcessIdentity = ProcessIdentity::new(INSTALLED);

/// Names this process as another copy of the app. An entry point calls it first, before any path, credential or
/// service is resolved; later it is refused. The installed executables never call it.
pub fn run_as(identity: Identity) -> Result<(), String> {
    IDENTITY.run_as(identity)
}

/// This process's identity: the installed app unless [`run_as`] named another.
pub fn identity() -> &'static Identity {
    IDENTITY.get()
}

/// The vault broker's service name, which clients discover (`rightkit_daemon` service record).
pub fn vault_service() -> String {
    identity().service("vault")
}

/// The installed app's bundle id (`src-tauri/tauri.conf.json`).
pub const BUNDLE_ID: &str = "com.orthiclabs.ward";

/// The credential store namespace of the app itself (device identity and licence).
pub fn credential_namespace() -> String {
    identity().namespace("com.orthiclabs")
}

/// The credential store namespace of one part of the app: `vault`, `sync`, `workload` or `browser`.
pub fn credential_namespace_of(part: &str) -> String {
    format!("{}.{part}", credential_namespace())
}

/// The `hello` app label of the Ward window: every `vault.*` method.
pub const VAULT_WINDOW_APP: &str = "ward";
/// The `hello` app label of the non-disclosing `ward-cli` broker client: status, lock and generation only.
/// Shell completions are local and never open the broker.
pub const VAULT_CLI_APP: &str = "ward-cli";
/// The `hello` app label of the agent endpoint (`ward-mcp`): the nine `vault.agent.*` agent methods and nothing else.
pub const VAULT_AGENT_APP: &str = "ward-agent";
/// The `hello` app label of the browser native messaging host on the vault broker: `EXTENSION_METHODS` only
/// (status, matches, a reveal limited to the password of a login the page matches, capture). The host names it.
pub const VAULT_EXTENSION_APP: &str = "ward-extension";

/// The service name of the Windows passkey provider's endpoint. It is a second local service of the engine, apart from
/// the vault broker: the broker's method lists are fixed by the vault crate (window, CLI and agent), and a passkey
/// provider belongs on none of them, so it has a table and an allowlist of its own.
pub fn passkey_service() -> String {
    identity().service("passkey")
}

/// The `hello` app label of the Windows passkey provider: the four `vault.passkey.*` methods and nothing else
/// (`rightkit_vault_engine::passkey`).
pub const PASSKEY_APP: &str = "ward-passkey";
/// The file stem of the provider executable installed beside the engine. The engine identifies the process on the
/// other end of every call as this executable before it answers.
pub const PASSKEY_PROVIDER_NAME: &str = "ward-passkey-provider";

/// The service name of the browser lockdown endpoint (W4-07): a local service of the engine of its own, like the passkey
/// provider's, because the vault broker's method lists are fixed by the vault crate and have no place for it.
pub fn browser_service() -> String {
    identity().service("browser")
}

/// The `hello` app label of the browser native messaging host: the lockdown method and nothing else.
pub const BROWSER_APP: &str = "ward-browser";
/// The file stem of the native messaging host installed beside the engine (crate `rightkit-vault-native-host`). The
/// engine identifies the process on the other end of every call as this executable before it answers.
pub const BROWSER_HOST_NAME: &str = "ward-browser-host";
/// The native-messaging host identifier browsers connect to (`connectNative`, manifest `name`, and
/// `<id>.json` / `<id>.firefox.json`).
pub const BROWSER_HOST_ID: &str = "com.orthiclabs.ward.vault";
/// The MCP server name reported in `initialize`.
pub const MCP_SERVER_NAME: &str = "ward-vault-mcp";

/// This app's private data root: `<app folder>/data`, owner-only. The first call makes the process-wide
/// release-or-test decision, before any store, log or credential opens. Every build decides "release": the real
/// per-user roots, with no override read from the environment.
pub fn app_data_root() -> Result<PathBuf, String> {
    IDENTITY.data_dir("data")
}

/// The per-user suite this app's local services live under (the engine's vault broker), from the same release
/// decision as [`app_data_root`], never from an environment variable.
pub fn app_suite() -> Result<Suite, String> {
    IDENTITY.suite()
}
