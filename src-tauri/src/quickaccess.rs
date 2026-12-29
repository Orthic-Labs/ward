//! Quick access from anywhere: the shortcut brings the window forward and asks it to open its search. The shortcut is
//! the person's choice, kept in the data root. macOS and Windows only.
use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, WebviewWindow, Wry};

/// The event the window opens its search on.
#[cfg(any(target_os = "macos", windows))]
const EVENT: &str = "ward://quick-access";
/// The file the chosen shortcut is kept in, under the data root.
const FILE: &str = "quick-access-shortcut";

/// What the settings screen shows.
#[derive(Serialize, Clone)]
pub struct ShortcutState {
    pub chord: String,
    /// `unsupported`, `invalid` or `in_use`.
    pub problem: Option<&'static str>,
}

#[cfg(any(target_os = "macos", windows))]
mod imp {
    use std::cell::RefCell;
    use std::path::Path;
    use std::sync::OnceLock;

    use tauri::{AppHandle, Emitter, Manager, Wry};

    use super::{ShortcutState, EVENT, FILE};
    use crate::shortcut::{wanted, Shortcut, DEFAULT};

    static APP: OnceLock<AppHandle<Wry>> = OnceLock::new();
    thread_local! {
        /// The registration and the chord it was asked for. The main thread's alone.
        static HELD: RefCell<Option<(Option<Shortcut>, ShortcutState)>> = const { RefCell::new(None) };
    }

    fn pressed() {
        let Some(app) = APP.get() else { return };
        if let Some(window) = app.get_webview_window("main") {
            let shown = window.show().and_then(|()| window.set_focus());
            if let Err(error) = shown.and_then(|()| app.emit_to("main", EVENT, ())) {
                eprintln!("Ward: quick access could not open: {error}");
            }
        }
    }

    fn chosen(data_root: &Path) -> String {
        std::fs::read_to_string(data_root.join(FILE))
            .ok()
            .filter(|text| wanted(text).is_some())
            .unwrap_or_else(|| DEFAULT.to_string())
    }

    fn apply(held: &mut (Option<Shortcut>, ShortcutState), text: &str) -> bool {
        let Some(chord) = wanted(text) else {
            held.1.problem = Some("invalid");
            return false;
        };
        let Some(shortcut) = held.0.as_mut() else {
            held.1.problem = Some("unsupported");
            return false;
        };
        if !shortcut.set(chord) {
            held.1.problem = Some("in_use");
            return false;
        }
        held.1 = ShortcutState {
            chord: text.to_string(),
            problem: None,
        };
        true
    }

    pub fn install(app: &AppHandle<Wry>, data_root: &Path) {
        APP.get_or_init(|| app.clone());
        let text = chosen(data_root);
        let mut held = (
            Shortcut::new(pressed),
            ShortcutState {
                chord: text.clone(),
                problem: None,
            },
        );
        apply(&mut held, &text);
        HELD.with_borrow_mut(|slot| *slot = Some(held));
    }

    pub fn state(data_root: &Path, change: Option<String>) -> ShortcutState {
        HELD.with_borrow_mut(|slot| {
            let Some(held) = slot.as_mut() else {
                return ShortcutState {
                    chord: chosen(data_root),
                    problem: Some("unsupported"),
                };
            };
            if let Some(text) = change {
                let mut answer = held.1.clone();
                if apply(held, text.trim()) {
                    let saved = rightkit_fs::atomic_write_private(
                        &data_root.join(FILE),
                        text.trim().as_bytes(),
                    );
                    if let Err(error) = saved {
                        eprintln!("Ward: the shortcut could not be saved: {error}");
                    }
                    return held.1.clone();
                }
                // The old shortcut still works; say why the new one was not taken.
                answer.problem = held.1.problem.take();
                return answer;
            }
            held.1.clone()
        })
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
mod imp {
    use std::path::Path;

    use tauri::{AppHandle, Wry};

    use super::{ShortcutState, FILE};

    pub fn install(_app: &AppHandle<Wry>, _data_root: &Path) {}

    pub fn state(data_root: &Path, _change: Option<String>) -> ShortcutState {
        ShortcutState {
            chord: std::fs::read_to_string(data_root.join(FILE)).unwrap_or_default(),
            problem: Some("unsupported"),
        }
    }
}

/// Where the choice is kept, for the command.
pub struct DataRoot(pub PathBuf);

/// Registers the shortcut. Call on the main thread.
pub fn install(app: &AppHandle<Wry>, data_root: &std::path::Path) {
    imp::install(app, data_root);
}

/// Reads the shortcut, or with `chord` moves it. A command without `async` runs on the main thread, where the
/// registration lives. Only the main window may ask.
#[tauri::command]
pub fn ward_quick_access(
    window: WebviewWindow,
    data_root: tauri::State<'_, DataRoot>,
    chord: Option<String>,
) -> Result<ShortcutState, String> {
    if window.label() != "main" {
        return Err("forbidden".to_string());
    }
    Ok(imp::state(&data_root.0, chord))
}
