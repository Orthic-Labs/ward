//! RightPass desktop shell. `rightkit-tauri-shell` hosts the window (hardened webview, window state, single
//! instance, tray and menu hooks, the renderer log commands) and, with its `engine` feature, supervises the
//! `rightpass-engine` sidecar: restart budget, per-call deadline, no replay of a timed-out call, and only the
//! methods in [`ENGINE_METHODS`] for the window (`rk_shell_engine_call`). The product's
//! work lives in `crates/engine` behind the rightkit-job-queue contract. The data root comes from
//! `rightpass_protocol::app_data_root`, which goes through `rightkit_daemon::mode` (nothing in the environment
//! can move it in a release build). `services` registers the settings, legal-receipt, licence and HTTP owners under
//! the shell's host caller policy.

pub mod quickfill;
pub mod services;

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use rightkit_child_process::OwnedCommand;
use rightkit_clipboard::{Board, ConcealedGuard};
use rightkit_crash::{install_process_hook, CrashConfig, ProcessKind};
use rightkit_credentials::{Config, Namespace, Store};
use rightkit_device::{credentials::CredentialStore, DeviceService};
use rightkit_tauri_shell::engine::{EnginePolicy, EngineSpec, RestartMode, RestartPolicy};
use rightkit_tauri_shell::logs_commands::{self, LogsConfig};
use rightkit_tauri_shell::Shell;
use rightpass_protocol::{app_data_root, identity};
use tauri::Manager;

/// Every engine method the window may call; the shell refuses any other. The window declares the same list
/// (`EngineCommand` in `src/lib/clients.ts`), and quick fill's two methods are in it.
pub const ENGINE_METHODS: &[&str] = &[
    "doctor",
    "browser.status",
    "browser.install",
    "browser.remove",
    "vault.status",
    "vault.create",
    "vault.unlock",
    "vault.unlock_device",
    "vault.enroll_device",
    "vault.unenroll_device",
    "vault.lock",
    "vault.change_password",
    "vault.collections",
    "vault.collection.add",
    "vault.list",
    "vault.get",
    "vault.matches",
    "vault.reveal",
    "vault.totp",
    "vault.capture.take",
    "vault.save",
    "vault.delete",
    "vault.generate",
    "vault.conflicts",
    "vault.resolve",
    "vault.import.preview",
    "vault.import.commit",
    "vault.export.sealed",
    "vault.health.report",
    "vault.health.breach_check",
    "vault.sync.status",
    "vault.sync.now",
    "vault.sync.devices",
    "vault.sync.pair_begin",
    "vault.sync.pair_confirm",
    "vault.sync.revoke",
    "vault.sync.configure",
    "vault.sync.set_token",
    "vault.sync.join_begin",
    "vault.sync.join_offer",
    "vault.sync.join_confirm",
    "vault.sync.join_countersign",
    "vault.sync.join_finish",
    "vault.recovery.kit",
    "vault.recovery.status",
    "vault.recovery.setup",
    "vault.recovery.rotate",
    "vault.backup.export",
    "vault.backup.restore",
    "vault.agent.approvals",
    "vault.agent.decide",
    "vault.agent.principals",
    "vault.agent.pair",
    "vault.agent.revoke",
    "vault.agent.receipts",
    "vault.workload.catalog",
    "vault.workload.list",
    "vault.workload.begin",
    "vault.workload.reveal",
    "vault.workload.issue",
    "vault.workload.revoke",
    "vault.workload.revocations",
    "vault.agent.grants",
    "vault.agent.halt",
    "vault.agent.resume",
    "vault.attachment.add",
    "vault.attachment.remove",
    "vault.attachment.save",
    "vault.attachments",
    "vault.backup.configure",
    "vault.backup.drill",
    "vault.backup.run",
    "vault.backup.status",
    "vault.defaults.get",
    "vault.defaults.set",
    "vault.edit",
    "vault.events",
    "vault.export.open",
    "vault.generate.passphrase",
    "vault.generate.username",
    "vault.generated.clear",
    "vault.generated.forget",
    "vault.generated.keep",
    "vault.generated.list",
    "vault.generated.reveal",
    "vault.health.dev_files",
    "vault.hotp",
    "vault.owner.decide",
    "vault.owner.pending",
    "vault.recovery_code.replace",
    "vault.recovery_code.status",
    "vault.recovery_code.take",
    "vault.search",
    "vault.templates",
    "vault.trash",
    "vault.trash.list",
    "vault.trash.purge",
    "vault.trash.restore",
    "vault.travel.leave",
    "vault.travel.return",
    "vault.travel.status",
    "vault.validate",
    "vault.version.restore",
    "vault.version.reveal",
    "vault.versions",
    "vault.versions.clear",
];

/// Engine launch and policy for the shell. The engine resolves its own data root, so the shell passes nothing
/// app-specific in the environment. A call that outlives its deadline kills the engine and fails; it is
/// never replayed. Restarts are on demand, within 5 per minute.
fn engine(program: PathBuf) -> Result<(EngineSpec, EnginePolicy), String> {
    let restart = RestartPolicy::new(
        RestartMode::OnDemand,
        5,
        Duration::from_secs(60),
        Duration::from_millis(100),
        Duration::from_secs(2),
    )
    .map_err(|e| e.to_string())?;
    let mut spec = EngineSpec::new(move || {
        let mut command = OwnedCommand::new(&program);
        command
            .command_mut()
            .args(rightpass_protocol::identity().engine_args)
            .arg("--stdio");
        command.windows_hide();
        command
    });
    spec.shutdown_grace = Duration::from_secs(2);
    spec.call_timeout = Some(Duration::from_secs(30));
    // No drain: on exit the engine, which holds the keys, stops at once rather than after calls in flight.
    let policy = EnginePolicy::default()
        .allow_methods(ENGINE_METHODS.iter().copied())
        .restart_policy(restart)
        .shutdown_drain(Duration::ZERO);
    Ok((spec, policy))
}

/// Packaged: Tauri places `externalBin` next to the executable (triple suffix stripped), else in the resource
/// folder. There is one build, so QA launches the installed app and its bundled engine; no environment
/// variable names another engine.
fn engine_path(package: &tauri::PackageInfo) -> std::io::Result<PathBuf> {
    rightkit_daemon::locate_program(rightpass_protocol::identity().engine, || {
        tauri::utils::platform::resource_dir(package, &tauri::utils::Env::default())
            .map_err(std::io::Error::other)
    })
}

const DEVICE_ACCOUNT: &str = "device-id";

/// The app's credential store (namespace = bundle identifier): the device identity and the licence record.
fn credential_store() -> Result<Store, String> {
    let namespace =
        Namespace::new(rightpass_protocol::credential_namespace()).map_err(|e| e.to_string())?;
    Ok(Store::open(Config::new(namespace)))
}

/// Device identity lives in the OS credential store through `rightkit-credentials` (adapted by
/// `rightkit-device`), so it survives profile wipes and is not a readable file. Read failures are errors,
/// never absence.
fn device_service(store: Store) -> Result<Arc<DeviceService<CredentialStore>>, String> {
    let store = CredentialStore::new(store, DEVICE_ACCOUNT).map_err(|e| e.to_string())?;
    Ok(Arc::new(DeviceService::new(store)))
}

#[tauri::command]
fn device_get_or_create(
    device: tauri::State<'_, Arc<DeviceService<CredentialStore>>>,
) -> Result<String, String> {
    device.get_or_create().map_err(|e| e.to_string())
}

/// Copy a secret with OS concealed/transient clipboard markers (`RP-C87`), restricted to trusted windows.
/// Returns whether the current OS supports concealed markers; never stores the plaintext in shell state.
#[tauri::command]
fn clipboard_copy_secret(
    window: tauri::Window,
    guard: tauri::State<'_, Arc<ConcealedGuard>>,
    value: String,
) -> Result<bool, String> {
    if !services::TRUSTED_WINDOWS.contains(&window.label()) {
        return Err("untrusted window".into());
    }
    guard.copy(&Board::General, &value)?;
    Ok(rightkit_clipboard::concealed_supported())
}

/// Clear the general clipboard only if its current content still matches the keyed hash of the last
/// secret copied through [`clipboard_copy_secret`]. Never overwrites newer user clipboard content.
#[tauri::command]
fn clipboard_clear_secret(
    window: tauri::Window,
    guard: tauri::State<'_, Arc<ConcealedGuard>>,
) -> Result<bool, String> {
    if !services::TRUSTED_WINDOWS.contains(&window.label()) {
        return Err("untrusted window".into());
    }
    guard.clear_if_unchanged(&Board::General)
}

pub type Builder = tauri::Builder<tauri::Wry>;

/// What an entry point adds to the app before its window opens. The shipped executable adds nothing.
pub trait StartupExtension {
    fn attach(&self, builder: Builder) -> Builder;
}

/// The shipped entry point's extension.
pub struct NoExtension;

impl StartupExtension for NoExtension {
    fn attach(&self, builder: Builder) -> Builder {
        builder
    }
}

/// Starts the app and runs it until the last window closes. A start that fails is reported on stderr and ends the
/// process with exit code 1: there is no window yet to show it in.
pub fn run(extension: &dyn StartupExtension) {
    if let Err(error) = start(extension) {
        eprintln!("RightPass could not start: {error}");
        std::process::exit(1);
    }
}

fn start(extension: &dyn StartupExtension) -> Result<(), Box<dyn std::error::Error>> {
    // The release-or-test decision comes first (inside app_data_root), before any store, log or credential opens.
    let data_root = app_data_root()?;
    install_process_hook(
        ProcessKind::Window,
        CrashConfig::new(
            "RightPass",
            env!("CARGO_PKG_VERSION"),
            data_root.join("crashes"),
        ),
    );
    let context: tauri::Context<tauri::Wry> = tauri::generate_context!();
    let (engine_spec, engine_policy) = engine(engine_path(context.package_info())?)?;
    // The shell plugin goes first of all that work at setup, so single-instance arbitration runs before any other.
    let shell = Shell::builder(identity().name)
        .app_name("RightPass")
        .frameless(true)
        .state_dir(data_root.join("shell"))
        .engine_with_policy(engine_spec, engine_policy)
        .build()
        .plugin();
    let clipboard = Arc::new(ConcealedGuard::new());
    // Ahead of the shell: plugins hear `Exit` in registration order, and the copied secret must be cleared before the
    // shell waits for its engine to stop, a wait the system may cut short by ending the process.
    let exit_guard = Arc::clone(&clipboard);
    let clear_on_exit = tauri::plugin::Builder::<tauri::Wry>::new("clear-on-exit")
        .on_event(move |_, event| {
            if let tauri::RunEvent::Exit = event {
                if let Err(error) = exit_guard.clear_if_unchanged(&Board::General) {
                    eprintln!("RightPass could not clear the copied secret on exit: {error}");
                }
            }
        })
        .build();
    let builder = tauri::Builder::default()
        .plugin(clear_on_exit)
        .plugin(shell);
    let store = credential_store()?;
    let device = device_service(store.clone())?;
    let license = services::license_setup(services::LICENSE.as_ref(), store, &data_root)
        .and_then(|setup| services::license_client(setup, device.clone()))?;
    extension
        .attach(builder)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(device)
        .manage(clipboard)
        .setup(move |app| {
            // Settings, legal receipt and licence, under one caller policy (main window only). Installed before
            // the log commands, which then ask the same policy.
            services::host_services(&data_root, license)?.install(app.handle())?;
            if let Some(http) = services::app_http(services::LICENSE.as_ref()) {
                app.manage(http);
            }
            let mut logs = LogsConfig::new(
                "RightPass",
                env!("CARGO_PKG_VERSION"),
                data_root
                    .join("logs")
                    .join("rightkit-renderer.events.jsonl"),
            );
            logs.build = "release".into();
            logs_commands::install(app.handle(), logs)?;
            // W2-07: the global Quick Access fill hotkey. A hotkey that cannot register (another program owns it) is
            // reported and the app runs without it: the in-window Quick Access still works.
            if let Err(error) = quickfill::install(app.handle()) {
                eprintln!("RightPass quick fill is unavailable: {error}");
            }
            Ok(())
        })
        // The shell's handler! registers its own commands and, with the `logs` feature, rightkit_logs_write/collect/clear.
        .invoke_handler(rightkit_tauri_shell::handler![
            device_get_or_create,
            clipboard_copy_secret,
            clipboard_clear_secret,
        ])
        .build(context)?
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                quickfill::shutdown(app);
            }
        });
    Ok(())
}
