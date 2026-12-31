//! Quick access from anywhere: the shortcut and the tray menu bring the window forward and ask it to open its search.
//! The shortcut is the person's choice, kept in the data root. macOS and Windows only.

use serde::Serialize;
use tauri::{AppHandle, Emitter, Listener, Manager, Wry};

/// The tray menu's item.
pub const TRAY_ITEM: &str = "quick-access";
/// The event the window opens its search on.
const EVENT: &str = "ward://quick-access";
/// What the settings screen sends, and what it is answered with.
const ASK: &str = "ward://shortcut-ask";
const ANSWER: &str = "ward://shortcut";
/// The file the chosen shortcut is kept in, under the data root.
const FILE: &str = "quick-access-shortcut";

/// What the settings screen shows.
#[derive(Serialize, Clone)]
pub struct ShortcutState {
    pub chord: String,
    /// `unsupported`, `invalid` or `in_use`.
    pub problem: Option<&'static str>,
}

/// Brings the window forward and asks it to open its search. A locked window shows its unlock screen first.
fn open(app: &AppHandle<Wry>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let shown = window.show().and_then(|()| window.set_focus());
    if let Err(error) = shown.and_then(|()| app.emit_to("main", EVENT, ())) {
        eprintln!("Ward: quick access could not open: {error}");
    }
}

/// Whether a tray event is a press on the Quick Access item.
fn tray_asks(payload: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(payload).is_ok_and(|event| {
        event.get("kind").and_then(|kind| kind.as_str()) == Some("menu")
            && event.get("id").and_then(|id| id.as_str()) == Some(TRAY_ITEM)
    })
}

#[cfg(any(target_os = "macos", windows))]
mod imp {
    use std::cell::RefCell;
    use std::path::Path;
    use std::sync::OnceLock;

    use tauri::{AppHandle, Wry};

    use super::{ShortcutState, FILE};
    use crate::shortcut::{wanted, Shortcut, DEFAULT};

    static APP: OnceLock<AppHandle<Wry>> = OnceLock::new();
    thread_local! {
        /// The registration and the chord it was asked for. The main thread's alone.
        static HELD: RefCell<Option<(Option<Shortcut>, ShortcutState)>> = const { RefCell::new(None) };
    }

    fn pressed() {
        if let Some(app) = APP.get() {
            super::open(app);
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

/// Registers the shortcut and answers the settings screen. Call on the main thread.
///
/// The screen asks and is answered by events, not by a command: the app registers no command of its own, so the shell's
/// trusted-window guard stays over every one. Only the `main` window exists and holds the event capability.
pub fn install(app: &AppHandle<Wry>, data_root: &std::path::Path) {
    imp::install(app, data_root);
    let tray = app.clone();
    app.listen(rightkit_tauri_shell::EVENT_TRAY, move |event| {
        if tray_asks(event.payload()) {
            open(&tray);
        }
    });
    let (handle, root) = (app.clone(), data_root.to_path_buf());
    app.listen(ASK, move |event| {
        // `{"chord": "..."}` moves the shortcut; anything else only reads it.
        let change = serde_json::from_str::<serde_json::Value>(event.payload())
            .ok()
            .and_then(|asked| Some(asked.get("chord")?.as_str()?.to_string()));
        let (app, root) = (handle.clone(), root.clone());
        // The registration lives on the main thread.
        let queued = handle.run_on_main_thread(move || {
            let state = imp::state(&root, change);
            if let Err(error) = app.emit_to("main", ANSWER, state) {
                eprintln!("Ward: the shortcut state could not be sent: {error}");
            }
        });
        if let Err(error) = queued {
            eprintln!("Ward: the shortcut could not be changed: {error}");
        }
    });
}

#[cfg(test)]
mod tests {
    use super::tray_asks;

    #[test]
    fn only_its_own_tray_item_opens_the_search() {
        assert!(tray_asks(r#"{"kind":"menu","id":"quick-access"}"#));
        assert!(!tray_asks(r#"{"kind":"menu","id":"lock"}"#));
        assert!(!tray_asks(r#"{"kind":"click"}"#));
        assert!(!tray_asks("not json"));
    }
}
