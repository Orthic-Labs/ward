//! rightpass-engine: the engine sidecar AND the headless CLI, one command table served by rightkit-job-queue.
//!
//!   rightpass-engine [--stdio]                    serve rightkit-job-queue frames over stdio (the shell supervises it)
//!   rightpass-engine <words> [--input <json>]     one-shot CLI (rightkit-job-queue `run_cli`); JSON on stdout
//!   rightpass-engine contract [--json]            the app's CLI contract (M22): every tool with its effect and approval
//!
//! Failure: `{"error":{"code","message"}}` on stdout. Exit codes: 0 ok, 1 state not reached, 2 refused or bad
//! usage (an unknown command included), 3 no result known.
//!
//! The executables are thin: `main.rs` calls [`run`].
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Arc};

mod agents;
mod owner;

use rightkit_crash::{install_process_hook, CrashConfig, ProcessKind};
use rightkit_credentials::{Config, Namespace, Store};
use rightkit_daemon::Service;
use rightkit_job_queue::{run_cli, serve, CommandSet, Dispatcher, CONTRACT_VERSION};
use rightkit_password_vault::broker::{Broker, BrokerConfig};
use rightkit_password_vault::engine::{AgentHook, OsKeyStore, VaultCommands};
use rightkit_password_vault::KdfParams;
use rightkit_power::{Event, Power};
use rightkit_vault_engine::browser::BrowserGuard;
use rightkit_vault_engine::health::HealthHost;
use rightkit_vault_engine::import::ImportHost;
use rightkit_vault_engine::passkey::PasskeyHost;
use rightkit_vault_engine::ssh::SshHost;
use rightkit_vault_engine::{commands, hook, Changed, SiblingService};
use rightkit_vault_sync::driver::{https, DriverConfig, SyncHost};
use rightkit_vault_workload::owner::WorkloadHost;
use rightpass_protocol::{app_data_root, app_suite, credential_namespace_of, ENGINE_NAME};
use serde_json::{json, Value};

const USAGE: &str = "usage: rightpass-engine [--stdio] | contract [--json] | doctor | --version";

/// The part of the OS credential store, and the account in it, that hold this device's vault Secret Key.
const VAULT_KEY_PART: &str = "vault";
const VAULT_KEY_ACCOUNT: &str = "secret-key";

/// The vault file under the app data root. Client sync keeps its state file beside it (`sync`).
const VAULT_DIR: &str = "vault";
const VAULT_FILE: &str = "vault.rkpv";

/// The halt marker beside the vault: it exists while the owner has stopped every agent.
const HALT_FILE: &str = "agents-stopped";
/// The app data folder, and the part of the credential store, of each feature that keeps state of its own.
const SYNC_PART: &str = "sync";
const WORKLOAD_PART: &str = "workload";
const SSH_DIR: &str = "ssh";
/// The start of an agent's SSH pipe name on Windows.
const SSH_PIPE_PREFIX: &str = "rightpass";
/// The name an open or sealed export carries.
const EXPORTER: &str = "RightPass";
/// The app's name in its sync, recovery and backup file formats.
const FORMAT_PREFIX: &str = "rightpass";

/// Exit code when the vault could not be locked and the process ends to drop its keys.
const LOCK_FAILED_EXIT: i32 = 1;

/// The tools RightPass exposes through its CLI contract (`rp` and `rightpass-engine`, RP-C74):
/// (name, summary, effect, approval). A stored secret leaves only through the four that need the owner's
/// approval in the window, once for each run; everything goes through the signed per-user broker (`rp`).
const TOOLS: &[(&str, &str, &str, &str)] = &[
    (
        "doctor",
        "Report engine version, data directory, contract version and registered methods.",
        "read",
        "none",
    ),
    (
        "rp status",
        "Report vault lock state, account and item count through the signed broker.",
        "read",
        "none",
    ),
    (
        "rp lock",
        "Lock the running vault immediately and drop all decrypted keys from memory.",
        "write",
        "none",
    ),
    (
        "rp list",
        "List non-secret item summaries (titles, usernames, origins, field names) from the unlocked vault.",
        "read",
        "none",
    ),
    (
        "rp match",
        "Find non-secret vault items matching an exact https origin.",
        "read",
        "none",
    ),
    (
        "rp generate",
        "Generate a fresh random password using the vault engine's CSPRNG.",
        "read",
        "none",
    ),
    (
        "rp read",
        "Print one field of an item, named by an rp:// reference, after the owner approves it in the window.",
        "read",
        "in_app",
    ),
    (
        "rp totp",
        "Print an item's current one-time code after the owner approves it in the window.",
        "read",
        "in_app",
    ),
    (
        "rp run",
        "Run a program with a .env profile's secrets in its environment after the owner approves that program.",
        "write",
        "in_app",
    ),
    (
        "rp inject",
        "Fill a template's secret references after the owner approves them in the window.",
        "write",
        "in_app",
    ),
];

/// The app's CLI contract (M22, schema rightkit-agent-tools/app-contract/1, contract version 2). Built here until
/// rightkit-agent-tools 0.4.0 ships `host::run`, which replaces this local builder.
fn contract() -> Value {
    json!({
        "contract": format!("{ENGINE_NAME}-cli"),
        "contract_version": 2,
        "schema": "rightkit-agent-tools/app-contract/1",
        "app": ENGINE_NAME,
        "app_version": env!("CARGO_PKG_VERSION"),
        "platforms": ["macos", "windows"],
        "exit_codes": { "0": "ok", "1": "state not reached", "2": "refused or bad usage", "3": "no result known" },
        "tools": TOOLS.iter().map(|(name, summary, effect, approval)| json!({
            "name": name, "summary": summary, "effect": effect, "approval": approval, "availability": "engine",
        })).collect::<Vec<_>>(),
    })
}

/// The vault file under the app data root.
fn vault_file(data: &Path) -> PathBuf {
    data.join(VAULT_DIR).join(VAULT_FILE)
}

/// The part of the OS credential store named `part`.
fn store(part: &str) -> Result<Store, String> {
    let namespace = Namespace::new(credential_namespace_of(part)).map_err(|e| e.to_string())?;
    Ok(Store::open(Config::new(namespace)))
}

/// Where this device's vault Secret Key is kept.
fn vault_key() -> Result<OsKeyStore, String> {
    Ok(OsKeyStore::new(store(VAULT_KEY_PART)?, VAULT_KEY_ACCOUNT))
}

/// The vault command set over the vault file under the app data root, its device Secret Key in the OS credential store.
fn vault_commands(data: &Path, hook: Arc<dyn AgentHook>) -> Result<VaultCommands, String> {
    rightpass_protocol::ensure_private_dir(&data.join(VAULT_DIR))?;
    Ok(VaultCommands::new(
        vault_file(data),
        KdfParams::recommended(),
        Box::new(vault_key()?),
    )
    .with_agent(hook))
}

/// Hosts the vault as the per-user local service on this user's suite. Every caller must carry the RightPass signing
/// identity (`owner::policy`). Without the idle lock the keys could outlive their use, so a broker whose idle lock
/// could not start is a failed start, not a degraded one.
fn start_broker(data: &Path, hook: Arc<dyn AgentHook>) -> Result<Arc<Broker>, String> {
    let suite = app_suite()?;
    // The third label: the agent endpoint (`rp-mcp`) may call the nine agent methods only (never decide, pair or reveal).
    let config = BrokerConfig::new(
        &rightpass_protocol::vault_service(),
        env!("CARGO_PKG_VERSION"),
        owner::WINDOW_APP,
        owner::CLI_APP,
        owner::policy(),
    )
    .agent_app(owner::AGENT_APP)
    // The fourth: the browser native messaging host (`rp-extension`), EXTENSION_METHODS only (W2-06).
    .extension_app(owner::EXTENSION_APP);
    let broker =
        Broker::start(&suite, vault_commands(data, hook)?, config).map_err(|e| e.to_string())?;
    if !broker.idle_lock_running() {
        return Err("the vault's idle lock could not start".to_string());
    }
    Ok(Arc::new(broker))
}

/// What runs beside the vault for as long as the engine does.
struct Vault {
    broker: Arc<Broker>,
    /// The window's command set: the vault's own methods and those of every feature below.
    window: Arc<dyn CommandSet>,
    ssh: SshHost,
    /// The endpoints of the passkey provider and the browser host.
    siblings: Vec<Service>,
}

/// Puts the engine together. Each feature gets the vault through the hook and adds its methods to the window's command
/// set alone; what an agent, `rp` or the browser may call is the broker's own list.
fn start_vault(data: &Path) -> Result<Vault, String> {
    let suite = app_suite()?;
    let agent = agents::AgentAccess::new(data.join(VAULT_DIR).join(HALT_FILE))?;
    let ssh = SshHost::start(agent.ssh_directory(), data.join(SSH_DIR), SSH_PIPE_PREFIX)?;
    let sync = SyncHost::new(DriverConfig {
        vault_file: vault_file(data),
        settings_dir: data.join(SYNC_PART),
        store: store(SYNC_PART)?,
        secret_key: Arc::new(vault_key()?),
        format_prefix: FORMAT_PREFIX.to_string(),
        notice: |message| eprintln!("{ENGINE_NAME}: {message}"),
        connect: https(),
    });
    let workload = WorkloadHost::new(data.join(WORKLOAD_PART), store(WORKLOAD_PART)?)?;
    // An import or a passkey writes the vault without the window's own save, so sync is told.
    let changed: Changed = {
        let sync = Arc::clone(&sync);
        Arc::new(move || sync.changed())
    };
    let import = ImportHost::new(data, EXPORTER, Arc::clone(&changed));
    let health = HealthHost::new();
    let passkeys = PasskeyHost::new(changed);
    let browser = BrowserGuard::new();

    let mut inner = agent.hook(ssh.wake());
    inner = workload.hook(sync.hook(inner));
    inner = hook(health.clone(), hook(import.clone(), inner));
    // Outermost: it sees every agent call, to tell the browser extension whether an agent is at work.
    inner = browser.hook(hook(passkeys.clone(), inner));

    let broker = start_broker(data, inner)?;
    let siblings = vec![
        browser.start(&suite, &sibling_browser())?,
        passkeys.start(&suite, &sibling_passkeys())?,
    ];
    let window = workload.commands(sync.commands(broker.command_set()));
    Ok(Vault {
        window: commands(health, commands(import, window)),
        broker,
        ssh,
        siblings,
    })
}

/// The browser's native messaging host, the one program that may ask whether an agent is at work.
fn sibling_browser() -> SiblingService {
    SiblingService {
        service: rightpass_protocol::browser_service(),
        app: rightpass_protocol::BROWSER_APP.to_string(),
        program: rightpass_protocol::BROWSER_HOST_NAME.to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        signers: owner::policy(),
    }
}

/// The operating system's passkey provider, the one program that may make or use a passkey.
fn sibling_passkeys() -> SiblingService {
    SiblingService {
        service: rightpass_protocol::passkey_service(),
        app: rightpass_protocol::PASSKEY_APP.to_string(),
        program: rightpass_protocol::PASSKEY_PROVIDER_NAME.to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        signers: owner::policy(),
    }
}

/// Drops the keys now. A lock that cannot be done leaves the process holding keys it was told to drop, so the process
/// ends instead (the supervisor restarts the engine on demand, locked).
fn lock_or_exit(broker: &Broker) {
    if broker.lock_now().is_err() {
        eprintln!("rightpass-engine: the vault could not be locked; exiting to drop its keys");
        std::process::exit(LOCK_FAILED_EXIT);
    }
}

/// Locks the vault when the session locks, the machine suspends, or the user signs out. The events come from
/// rightkit-power, the owner of the device's power and session state; this only decides what they mean here.
/// Resume and unlock do nothing: the vault stays locked until the person unlocks it.
fn watch_session(broker: Arc<Broker>) -> Result<(), String> {
    let (wake, woken) = mpsc::channel::<()>();
    let power = Power::spawn(move || {
        let _sent = wake.send(()).is_ok();
    });
    // The reader runs this itself as the system goes to sleep, before any event is read: the keys are gone before
    // the machine is (macOS does not wait for the event to be handled).
    let on_sleep = Arc::clone(&broker);
    power.on_suspending(move || lock_or_exit(&on_sleep));
    std::thread::Builder::new()
        .name("rightpass-session-lock".into())
        .spawn(move || {
            while woken.recv().is_ok() {
                for event in power.events() {
                    match event {
                        Event::Locked => lock_or_exit(&broker),
                        Event::Suspending(ack) | Event::EndingSession(ack) => {
                            lock_or_exit(&broker);
                            ack.done();
                        }
                        Event::Resumed | Event::Unlocked => {}
                        // An event this version does not know may be the machine leaving its owner.
                        _ => lock_or_exit(&broker),
                    }
                }
            }
        })
        .map(|_handle| ())
        .map_err(|e| format!("session watcher: {e}"))
}

/// The one dispatcher behind both surfaces. `vault` is the vault command set the broker shares with the window (stdio
/// only). The one-shot CLI has none: a second process that opens the vault would be a second key holder, so vault access
/// outside the window goes through `rp` and the broker.
fn dispatcher(data: &Path, vault: Option<Arc<dyn CommandSet>>) -> Dispatcher {
    let root = data.display().to_string();
    let dispatcher = Dispatcher::new(ENGINE_NAME, env!("CARGO_PKG_VERSION")).with_doctor(Arc::new(
        move |dry_run: bool, methods: &[String]| {
            json!({
                "ok": true,
                "engine": ENGINE_NAME,
                "version": env!("CARGO_PKG_VERSION"),
                "contract_version": CONTRACT_VERSION,
                "app_data": root,
                "dry_run": dry_run,
                "methods": methods,
            })
        },
    ));
    match vault {
        Some(vault) => dispatcher.with(vault),
        None => dispatcher,
    }
}

fn exit_with(code: &str, message: &str, exit: i32) -> ! {
    println!(
        "{}",
        json!({ "error": { "code": code, "message": message } })
    );
    std::process::exit(exit)
}

/// The whole program: the arguments decide between the sidecar and the one-shot CLI.
pub fn run(args: Vec<String>) {
    match args.first().map(String::as_str) {
        Some("--version") | Some("-V") => {
            println!("{}", json!({ "version": env!("CARGO_PKG_VERSION") }));
            return;
        }
        Some("--help") | Some("-h") | Some("help") => {
            eprintln!("{USAGE}");
            return;
        }
        // The contract needs no data root and opens no store: an agent may read it before the app ever ran.
        Some("contract") => {
            println!("{}", contract());
            return;
        }
        _ => {}
    }
    // `app_data_root` makes the process-wide release-or-test decision first (rightkit_daemon::mode), before any store opens.
    let data = app_data_root().unwrap_or_else(|e| exit_with("data_root", &e, 1));
    install_process_hook(
        ProcessKind::Engine,
        CrashConfig::new(ENGINE_NAME, env!("CARGO_PKG_VERSION"), data.join("crashes")),
    );

    if args.is_empty() || args[0] == "--stdio" {
        // The supervised engine is the one process that holds vault keys: the broker hosts the vault, the window's
        // stdio calls go through the SAME vault (and its idle clock), and the OS session events lock it.
        let vault = start_vault(&data).unwrap_or_else(|e| exit_with("vault_start", &e, 1));
        watch_session(Arc::clone(&vault.broker))
            .unwrap_or_else(|e| exit_with("session_watch", &e, 1));
        let served = serve(
            Arc::new(dispatcher(&data, Some(vault.window))),
            io::BufReader::new(io::stdin()),
            io::stdout(),
            false,
        );
        // Drop the keys before the process ends, whatever ended the serve loop.
        let locked = vault.broker.lock_now();
        // `exit` runs no destructors: remove the SSH sockets and close their connections first.
        vault.ssh.shutdown();
        for service in &vault.siblings {
            service.shutdown();
        }
        std::process::exit(if served.is_ok() && locked.is_ok() {
            0
        } else {
            1
        });
    }

    // One-shot CLI: no vault. Only the supervised engine holds vault keys; `rp` reaches them through the broker.
    let dispatcher = dispatcher(&data, None);

    let mut out: Vec<u8> = Vec::new();
    let code = run_cli(
        &dispatcher,
        args.into_iter(),
        &mut io::stdin(),
        &mut out,
        &mut io::stderr(),
    );
    // An unknown command is a refusal (exit 2, code `unknown_command`), as rightkit-job-queue reports it: exit 3 means no result known.
    // A result that cannot be written is a result the caller never saw: exit 3 (no result known).
    let code = match io::stdout().write_all(&out) {
        Ok(()) => code,
        Err(_) => 3,
    };
    std::process::exit(code);
}
