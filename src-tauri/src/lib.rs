//! RightPass desktop shell. `rightkit-tauri-shell` hosts the window (hardened webview, window state, single
//! instance, tray and menu hooks, the renderer log commands) and, with its `engine` feature, supervises the
//! `rightpass-engine` sidecar: restart budget, per-call deadline, no replay of a timed-out call, and only the
//! vault engine's window methods (`rk_shell_engine_call`). The product's
//! work lives in `crates/engine` behind the rightkit-job-queue contract. The data root comes from
//! `rightpass_protocol::app_data_root`, which goes through `rightkit_daemon::mode` (nothing in the environment
//! can move it in a release build). `services` registers the settings, legal-receipt, licence and HTTP owners under
//! the shell's host caller policy.

pub mod quickfill;
pub mod services;

use std::path::PathBuf;
use std::time::Duration;

use rightkit_child_process::OwnedCommand;
use rightkit_crash::{install_process_hook, CrashConfig, ProcessKind};
use rightkit_credentials::{Config, Namespace, Store};
use rightkit_tauri_shell::engine::{EnginePolicy, EngineSpec, RestartMode, RestartPolicy};
use rightkit_tauri_shell::logs_commands::{self, LogsConfig};
use rightkit_tauri_shell::relaunch::{self, Protocol};
use rightkit_tauri_shell::startup_error::{self, StartupErrorOptions};
use rightkit_tauri_shell::Shell;
use rightkit_vault_engine::assembly::window_methods;
use rightpass_protocol::{app_data_root, identity};
use tauri::Manager;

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
        .allow_methods(window_methods())
        .restart_policy(restart)
        // The window opens before the engine is ready: its first call waits as long as the engine may take to start.
        .supervisor_config(|config| config.with_ready_wait(Duration::from_secs(30)))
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

/// The app's credential store (namespace = bundle identifier): the device identity and the licence record.
fn credential_store() -> Result<Store, String> {
    let namespace =
        Namespace::new(rightpass_protocol::credential_namespace()).map_err(|e| e.to_string())?;
    Ok(Store::open(Config::new(namespace)))
}

/// What an entry point adds to the app before its window opens (`NoExtension`, the shipped one, adds nothing).
pub use rightkit_tauri_shell::startup_extension::{Builder, NoExtension, StartupExtension};

/// The private restart after an update: the helper is this program again, started with this flag.
pub fn relaunch_protocol() -> Protocol {
    Protocol::new("--rightpass-update-relaunch-helper")
}

/// Starts the app and runs it until the last window closes. A start that fails is reported on stderr and in a native
/// dialog, which closes itself so that an unattended launch still ends, with exit code 1.
pub fn run(extension: &dyn StartupExtension) {
    if let Err(error) = start(extension) {
        // With a time limit the shell writes the prefix and the message to stderr before it shows the dialog.
        let options = StartupErrorOptions::new()
            .stderr_prefix("RightPass could not start: ")
            .give_up_after(Duration::from_secs(60));
        startup_error::show_with("RightPass could not start", &error.to_string(), &options);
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
    // Quick fill after the shell, so a second launch hands over before a hotkey is registered.
    let builder = tauri::Builder::default()
        .plugin(shell)
        .plugin(quickfill::plugin());
    let store = credential_store()?;
    let license = services::license_client(store, &data_root)?;
    extension
        .attach(builder)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(move |app| {
            relaunch::install(app.handle(), relaunch_protocol(), None);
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
            Ok(())
        })
        // The shell's handler! registers its own commands, the concealed clipboard pair among them, and, with the
        // `logs` feature, rightkit_logs_write/collect/clear.
        .invoke_handler(rightkit_tauri_shell::handler![])
        .run(context)?;
    Ok(())
}
