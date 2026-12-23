//! Quick Access fill (W2-07): the chord and the words. The flow, the hotkey, the menu and the typing are
//! `rightkit-tauri-shell`'s `quick_fill` plugin. Nothing is ever typed into RightPass, into the picker, or into an
//! elevated app, and there is no clipboard fallback. Desktop apps are not filled: the engine has no app-match method
//! yet (needed: a `vault.matches_app`).

use rightkit_tauri_shell::quick_fill::{self, QuickFillConfig, QuickFillWords};
use tauri::plugin::TauriPlugin;
use tauri::Wry;

const CONFIG: QuickFillConfig = QuickFillConfig {
    // Configurable later through settings.
    chord: "Ctrl+Shift+Space",
    max_items: 9,
    words: QuickFillWords {
        locked: "RightPass is locked",
        open: "Open RightPass",
        no_login: |host| format!("No saved login for {host}"),
        more: |count| format!("{count} more in RightPass"),
        login: |title, user| {
            let title = title.unwrap_or("Login");
            match user {
                Some(user) => format!("{title} - {user}"),
                None => title.to_string(),
            }
        },
        untrusted_browser: "Quick fill works in Chrome, Edge, Firefox, Brave, Vivaldi and Opera.",
        not_web_page: "Quick fill does not fill desktop apps yet.",
        engine_not_ready: "RightPass is starting; try again.",
        lookup_failed: "RightPass could not look up logins.",
        locked_notice: "RightPass is locked. Unlock it first.",
        no_username: "This login has no username. Click its password field and try again.",
        reveal_failed: "RightPass could not read the password.",
        password_unusable: "The saved password cannot be typed.",
        own_process: "the app in front is RightPass itself",
        elevated_target: "the app in front runs as administrator; RightPass will not fill it",
    },
};

pub fn plugin() -> TauriPlugin<Wry> {
    quick_fill::plugin(CONFIG)
}
