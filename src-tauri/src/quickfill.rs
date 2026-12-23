//! Quick Access fill (W2-07): a global hotkey opens a native picker that fills the app in front.
//!
//! The order, the browser trust table, the page-origin decision, the engine methods and the reply reading are
//! RightKit's (`rightkit-automation::desktop::quick_fill`); this file supplies the app's side of that flow: the
//! chord, the shell's engine, the native menu labels, the notice words and the window. Nothing is ever typed into RightPass,
//! into the picker, or into an elevated app, and there is no clipboard fallback.
//!
//! A page origin is what the app reports through UI Automation, so it is trusted only from a browser whose
//! Authenticode signer is verified (RightKit's `TRUSTED_BROWSERS`). Desktop apps are not filled: the engine has no
//! app-match method yet (needed: a `vault.matches_app`, see the work-order report). Windows only; elsewhere
//! `install` does nothing.

#[cfg(windows)]
pub use imp::{install, shutdown};

#[cfg(not(windows))]
pub fn install(_app: &tauri::AppHandle) -> Result<(), String> {
    Ok(())
}

#[cfg(not(windows))]
pub fn shutdown(_app: &tauri::AppHandle) {}

#[cfg(windows)]
mod imp {
    use std::path::Path;
    use std::sync::Mutex;

    use rightkit_automation::desktop::quick_fill::{
        self, End, Failure, Login, Notice, Offer, Pick, QuickFillPorts,
    };
    use rightkit_automation::desktop::verified_fill::{
        capture_foreground, pick_native, FillRefusal, PickerEntry,
    };
    use rightkit_hotkeys::parse_chord;
    use rightkit_hotkeys::windows::GlobalHotkeys;
    use rightkit_tauri_shell::ShellState;
    use serde_json::Value;
    use tauri::Manager;

    /// The default chord. Configurable later through settings; the registration is replaced, never doubled.
    const DEFAULT_CHORD: &str = "Ctrl+Shift+Space";
    /// Logins listed at most; the rest are reached through the app.
    const MAX_ITEMS: usize = 9;

    /// Keeps the hotkey registration alive for the life of the app.
    struct Hotkey(Mutex<Option<GlobalHotkeys>>);

    /// The app's side of the fill: the engine, the menu, the notices. The flow itself is RightKit's.
    struct Desk<'a> {
        app: &'a tauri::AppHandle,
    }

    /// Start the focus observer and register the hotkey. The hotkey callback only hands off to a worker thread:
    /// the picker is a modal loop and the engine call can take a moment.
    pub fn install(app: &tauri::AppHandle) -> Result<(), String> {
        rightkit_automation::desktop::start_focus_observer();
        let chord = parse_chord(DEFAULT_CHORD).map_err(|e| format!("quick fill chord: {e:?}"))?;
        let handle = app.clone();
        let hotkeys = GlobalHotkeys::new(move |_id| {
            let app = handle.clone();
            let spawned = std::thread::Builder::new()
                .name("rightpass-quickfill".into())
                .spawn(move || run_fill(&app));
            if let Err(error) = spawned {
                eprintln!("RightPass quick fill could not start a worker: {error}");
            }
        })?;
        hotkeys.register(&chord).map_err(|e| e.to_string())?;
        app.manage(Hotkey(Mutex::new(Some(hotkeys))));
        Ok(())
    }

    /// Unregister the hotkey (app exit).
    pub fn shutdown(app: &tauri::AppHandle) {
        if let Some(hotkey) = app.try_state::<Hotkey>() {
            if let Ok(mut held) = hotkey.0.lock() {
                held.take();
            }
        }
    }

    fn run_fill(app: &tauri::AppHandle) {
        // RightKit runs one fill at a time and pins the target before any window of ours exists.
        let mut desk = Desk { app };
        if quick_fill::fill(&mut desk, capture_foreground, MAX_ITEMS) == End::OpenRequested {
            open_main_window(app);
        }
    }

    fn open_main_window(app: &tauri::AppHandle) {
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        for step in [window.unminimize(), window.show(), window.set_focus()] {
            if let Err(error) = step {
                eprintln!("RightPass quick fill could not show the window: {error}");
            }
        }
    }

    impl Desk<'_> {
        /// The shell's engine, by method name. `Err(None)`: there is none; else the engine's error code.
        fn call(&self, method: &str, params: Value) -> Result<Value, Option<String>> {
            let engine = self
                .app
                .try_state::<ShellState>()
                .and_then(|state| state.engine.clone())
                .ok_or(None)?;
            engine
                .call(self.app, method, params)
                .map_err(|error| Some(error.code))
        }
    }

    impl QuickFillPorts for Desk<'_> {
        fn signed_by(&self, image: &Path, signer: &str) -> bool {
            rightkit_daemon::verify_authenticode(image, Some(signer)).is_ok()
        }

        fn matches(&mut self, origin: &str) -> Result<Value, Failure> {
            quick_fill::engine_matches(&|method, params| self.call(method, params), origin)
        }

        fn pick(&mut self, offer: &Offer<'_>) -> Pick {
            let mut entries: Vec<PickerEntry> = Vec::new();
            let count = match offer {
                Offer::Locked => {
                    entries.push(PickerEntry {
                        label: "RightPass is locked".into(),
                        enabled: false,
                    });
                    0
                }
                Offer::NoLogin { origin } => {
                    entries.push(PickerEntry {
                        label: format!("No saved login for {}", origin_host(origin)),
                        enabled: false,
                    });
                    0
                }
                Offer::Logins { logins, more } => {
                    for login in logins.iter() {
                        entries.push(PickerEntry {
                            label: login_label(login),
                            enabled: true,
                        });
                    }
                    if *more > 0 {
                        entries.push(PickerEntry {
                            label: format!("{more} more in RightPass"),
                            enabled: false,
                        });
                    }
                    logins.len()
                }
            };
            let open = entries.len();
            entries.push(PickerEntry {
                label: "Open RightPass".into(),
                enabled: true,
            });
            match pick_native(&entries) {
                None => Pick::Dismissed,
                Some(index) if index == open => Pick::Open,
                Some(index) if index < count => Pick::Login(index),
                Some(_) => Pick::Dismissed,
            }
        }

        fn reveal(&mut self, id: &str) -> Result<Value, Failure> {
            quick_fill::engine_reveal(&|method, params| self.call(method, params), id)
        }

        fn notify(&mut self, notice: Notice) {
            show_notice(&notice_text(&notice));
        }
    }

    /// A one-line, unselectable menu: the way a refusal is told without a window that could take typing.
    fn show_notice(message: &str) {
        let _chosen = pick_native(&[PickerEntry {
            label: message.to_string(),
            enabled: false,
        }]);
    }

    /// The words for each notice. Copy lives here, not in RightKit.
    fn notice_text(notice: &Notice) -> String {
        match notice {
            Notice::UntrustedBrowser => {
                "Quick fill works in Chrome, Edge, Firefox, Brave, Vivaldi and Opera.".into()
            }
            Notice::NotWebPage => "Quick fill does not fill desktop apps yet.".into(),
            Notice::EngineNotReady => "RightPass is starting; try again.".into(),
            Notice::LookupFailed => "RightPass could not look up logins.".into(),
            Notice::Locked => "RightPass is locked. Unlock it first.".into(),
            Notice::NoUsername => {
                "This login has no username. Click its password field and try again.".into()
            }
            Notice::RevealFailed => "RightPass could not read the password.".into(),
            Notice::PasswordUnusable => "The saved password cannot be typed.".into(),
            Notice::Refused(FillRefusal::OwnProcess) => {
                "the app in front is RightPass itself".into()
            }
            Notice::Refused(FillRefusal::ElevatedTarget) => {
                "the app in front runs as administrator; RightPass will not fill it".into()
            }
            Notice::Refused(refusal) => refusal.to_string(),
        }
    }

    fn login_label(login: &Login) -> String {
        let title = login.title.as_deref().unwrap_or("Login");
        match &login.username {
            Some(user) => format!("{title} - {user}"),
            None => title.to_string(),
        }
    }

    fn origin_host(origin: &str) -> &str {
        origin.split_once("://").map_or(origin, |(_, rest)| rest)
    }
}
