//! Ward desktop shell. `rightkit-tauri-shell` hosts the window (hardened webview, window state, single
//! instance, tray and menu hooks, the renderer log commands) and, with its `engine` feature, supervises the
//! `ward-engine` sidecar: restart budget, per-call deadline, no replay of a timed-out call, and only the
//! vault engine's window methods (`rk_shell_engine_call`). The product's
//! work lives in `crates/engine` behind the rightkit-job-queue contract. The data root comes from
//! `ward_protocol::app_data_root`, which goes through `rightkit_daemon::mode` (nothing in the environment
//! can move it in a release build). `services` registers the settings, legal-receipt, licence and HTTP owners under
//! the shell's host caller policy.

pub mod quickaccess;
pub mod quickfill;
pub mod services;
#[cfg(any(target_os = "macos", windows, test))]
mod shortcut;

use std::path::PathBuf;
use std::time::Duration;

use rightkit_child_process::OwnedCommand;
use rightkit_crash::{install_process_hook, CrashConfig, ProcessKind};
use rightkit_credentials::{Config, Namespace, Store};
use rightkit_tauri_shell::bundled_program::bundled_program_path;
use rightkit_tauri_shell::engine::{EnginePolicy, EngineSpec, RestartMode, RestartPolicy};
use rightkit_tauri_shell::logs_commands::{self, LogsConfig};
use rightkit_tauri_shell::menu::MenuEntry;
use rightkit_tauri_shell::relaunch::{self, Protocol};
use rightkit_tauri_shell::tray::TraySpec;
use rightkit_tauri_shell::webview2_env::{self, ProfileEnv};
use rightkit_tauri_shell::Shell;
use rightkit_vault_engine::assembly::{new_launch_secret, window_methods, LAUNCH_SECRET_ENV};
use tauri::Manager;
use ward_protocol::{app_data_root, identity};

/// A new person makes an account and a vault in the browser meanwhile. The engine gives up by itself after 45 minutes.
const BROWSER_WAIT: Duration = Duration::from_secs(46 * 60);
/// What waits for a person at a system prompt, for the network, or works through a whole vault or its files.
const LONG_WAIT: Duration = Duration::from_secs(10 * 60);
const LONG_CALLS: &[&str] = &[
    "vault.account.browser_open",
    "vault.attachment.add",
    "vault.attachment.save",
    "vault.backup.drill",
    "vault.backup.export",
    "vault.backup.restore",
    "vault.backup.run",
    "vault.change_password",
    "vault.enroll_device",
    "vault.export.open",
    "vault.export.sealed",
    "vault.health.breach_check",
    "vault.health.dev_files",
    "vault.import.commit",
    "vault.import.preview",
    "vault.owner.decide",
    "vault.recovery.rotate",
    "vault.recovery.setup",
    "vault.recovery_code.replace",
    "vault.sync.join_finish",
    "vault.sync.now",
    "vault.sync.revoke",
    "vault.sync.set_aside",
    "vault.travel.leave",
    "vault.travel.return",
    "vault.unlock_device",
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
    let args = ward_protocol::identity().engine_args;
    let mut spec = EngineSpec::new(move || {
        let mut command = OwnedCommand::new(&program);
        command.command_mut().args(args).arg("--stdio");
        // The engine serves only a parent that hands it a secret made for this start. With none it refuses.
        if let Ok(secret) = new_launch_secret() {
            command.command_mut().env(LAUNCH_SECRET_ENV, secret);
        }
        command.windows_hide();
        command
    });
    spec.shutdown_grace = Duration::from_secs(2);
    spec.call_timeout = Some(Duration::from_secs(30));
    // No drain: on exit the engine, which holds the keys, stops at once rather than after calls in flight.
    let policy = EnginePolicy::default()
        .allow_methods(window_methods())
        .timeout_class(LONG_WAIT, LONG_CALLS.iter().copied())
        .method_timeout("vault.account.browser_finish", BROWSER_WAIT)
        .restart_policy(restart)
        // The window opens before the engine is ready: its first call waits as long as the engine may take to start.
        .supervisor_config(|config| config.with_ready_wait(Duration::from_secs(30)))
        .shutdown_drain(Duration::ZERO);
    Ok((spec, policy))
}

/// The menu-bar extra on macOS and the notification-area icon on Windows.
fn tray() -> TraySpec {
    TraySpec {
        tooltip: "Ward".into(),
        show_label: "Open Ward".into(),
        quit_label: "Quit Ward".into(),
        items: vec![
            // `quickaccess` answers it, as it does the shortcut.
            MenuEntry::Item {
                id: quickaccess::TRAY_ITEM.into(),
                label: "Quick Access".into(),
                accelerator: None,
                enabled: true,
            },
            // The window answers it (`src/App.tsx`), also while it is hidden.
            MenuEntry::Item {
                id: "lock".into(),
                label: "Lock Ward".into(),
                accelerator: None,
                enabled: true,
            },
        ],
        ..TraySpec::default()
    }
}

/// The app's credential store (namespace = bundle identifier): the device identity and the licence record.
fn credential_store() -> Result<Store, String> {
    let namespace =
        Namespace::new(ward_protocol::credential_namespace()).map_err(|e| e.to_string())?;
    Ok(Store::open(Config::new(namespace)))
}

/// The window of a development build that loads from the dev URL: it can be looked at and moved, and nothing else.
/// No engine, no host service, no plugin and no command is registered, so whatever answered on that port is handed no
/// part of this computer. Work that needs the vault runs a build with the pages packed in (`ward-dev`).
fn open_without_commands(
    context: tauri::Context<tauri::Wry>,
    data_root: PathBuf,
) -> Result<(), Box<dyn std::error::Error>> {
    eprintln!(
        "Ward: the pages come from the dev server, so the window has no commands and no vault"
    );
    let shell = Shell::builder(identity().name)
        .app_name("Ward")
        .frameless(true)
        .state_dir(data_root.join("shell"))
        .build()
        .plugin();
    tauri::Builder::default().plugin(shell).run(context)?;
    Ok(())
}

/// What an entry point adds to the app before its window opens (`NoExtension`, the shipped one, adds nothing).
pub use rightkit_tauri_shell::startup_extension::{
    Builder, NoExtension, Presentation, StartupExtension,
};

/// The private restart after an update: the helper is this program again, started with this flag.
pub fn relaunch_protocol() -> Protocol {
    Protocol::new("--ward-update-relaunch-helper")
}

/// Starts the app and runs it until the last window closes. A start that fails is reported on stderr, with exit code 1.
pub fn run(extension: &dyn StartupExtension) {
    if let Err(error) = start(extension) {
        eprintln!("Ward could not start: {error}");
        std::process::exit(1);
    }
}

fn start(extension: &dyn StartupExtension) -> Result<(), Box<dyn std::error::Error>> {
    // The release-or-test decision comes first (inside app_data_root), before any store, log or credential opens.
    let data_root = app_data_root()?;
    install_process_hook(
        ProcessKind::Window,
        CrashConfig::new("Ward", env!("CARGO_PKG_VERSION"), data_root.join("crashes")),
    );
    // A test session is hidden from the person at this computer; the shipped app has none.
    rightkit_tauri_shell::startup_extension::begin_session(extension);
    // WebView2 names its folder after the app's identifier, which a tester has in common with the installed app. Under the
    // data folder each has its own.
    if cfg!(windows) {
        webview2_env::apply(&ProfileEnv::new().user_data_folder(data_root.join("webview")))?;
    }
    let context: tauri::Context<tauri::Wry> = tauri::generate_context!();
    // A build without the `custom-protocol` feature loads its pages from the dev server's fixed local port, which any
    // program on the machine may take first. That window is given nothing: see `open_without_commands`.
    if tauri::is_dev() {
        return open_without_commands(context, data_root);
    }
    // The bundled engine, beside this executable or in the resource folder. There is one build, so QA launches the
    // installed app and its bundled engine; no environment variable names another engine.
    let engine_program = bundled_program_path(identity().engine, context.package_info())?;
    let (engine_spec, engine_policy) = engine(engine_program)?;
    // The shell plugin goes first of all that work at setup, so single-instance arbitration runs before any other.
    // Ward stays when its window is closed: the engine lives in this process's child, and the browser extension and
    // quick access need it. It leaves from the tray's Quit. A login launch (`--background`) starts with no window.
    let shell = Shell::builder(identity().name)
        .app_name("Ward")
        .frameless(true)
        .state_dir(data_root.join("shell"))
        .tray(tray())
        // A tester's hidden session has nobody to choose Quit in the tray: asked to close, it ends as a quit does.
        .close_to_tray(!extension.presentation().is_some_and(|shown| shown.hidden))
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
            rightkit_tauri_shell::startup_extension::apply_hidden_session(app);
            relaunch::install(app.handle(), relaunch_protocol(), None);
            // Settings, legal receipt and licence, under one caller policy (main window only). Installed before
            // the log commands, which then ask the same policy.
            services::host_services(&data_root, license)?.install(app.handle())?;
            if let Some(http) = services::app_http(services::LICENSE.as_ref()) {
                app.manage(http);
            }
            let mut logs = LogsConfig::new(
                "Ward",
                env!("CARGO_PKG_VERSION"),
                data_root
                    .join("logs")
                    .join("rightkit-renderer.events.jsonl"),
            );
            logs.build = "release".into();
            logs_commands::install(app.handle(), logs)?;
            quickaccess::install(app.handle(), &data_root);
            Ok(())
        })
        // The shell's handler! registers its own commands, the concealed clipboard pair among them, and, with the
        // `logs` feature, rightkit_logs_write/collect/clear.
        .invoke_handler(rightkit_tauri_shell::handler![])
        .run(context)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A call past its deadline stops the engine, so a sign-in in the browser must not have the ordinary one.
    #[test]
    fn a_call_that_waits_for_a_person_is_not_cut_short() {
        let (spec, policy) = engine(PathBuf::from("engine")).expect("engine policy");
        let limit = |method: &str| policy.timeout_for(method, spec.call_timeout);
        assert!(limit("vault.account.browser_finish") > Some(Duration::from_secs(45 * 60)));
        assert_eq!(limit("vault.status"), Some(Duration::from_secs(30)));
        for method in LONG_CALLS {
            assert_eq!(limit(method), Some(LONG_WAIT), "{method}");
            assert!(
                window_methods().contains(method),
                "{method} is no call of the window"
            );
        }
    }
}
