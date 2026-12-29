//! The one system-wide shortcut, on macOS and Windows, through `rightkit-hotkeys`. No window and no Tauri type here:
//! this is only "which keys, and are they ours".
use rightkit_hotkeys::{parse_chord, Chord};

/// What the shortcut is until the person picks another.
pub const DEFAULT: &str = if cfg!(target_os = "macos") {
    "Cmd+Shift+K"
} else {
    "Ctrl+Shift+K"
};

/// A chord the person may pick: it parses, and holds at least one modifier, so no plain key is taken from other apps.
pub fn wanted(text: &str) -> Option<Chord> {
    parse_chord(text)
        .ok()
        .filter(|chord| !chord.modifiers.is_empty())
}

#[cfg(target_os = "macos")]
use rightkit_hotkeys::macos::global::GlobalHotkeys;
#[cfg(windows)]
use rightkit_hotkeys::windows::GlobalHotkeys;

/// The registration, held for as long as this lives. Make and use it on the main thread.
#[cfg(any(target_os = "macos", windows))]
pub struct Shortcut {
    keys: GlobalHotkeys,
    #[cfg(target_os = "macos")]
    held: Option<(rightkit_hotkeys::macos::global::HotkeyId, Chord)>,
    #[cfg(windows)]
    held: Option<Chord>,
}

#[cfg(any(target_os = "macos", windows))]
impl Shortcut {
    #[cfg(target_os = "macos")]
    pub fn new(pressed: fn()) -> Option<Shortcut> {
        use rightkit_hotkeys::HotkeyState;
        let keys = GlobalHotkeys::new(move |_, state| {
            if state == HotkeyState::Pressed {
                pressed();
            }
        })
        .ok()?;
        Some(Shortcut { keys, held: None })
    }

    #[cfg(windows)]
    pub fn new(pressed: fn()) -> Option<Shortcut> {
        let keys = GlobalHotkeys::new(move |_| pressed()).ok()?;
        Some(Shortcut { keys, held: None })
    }

    // A release the system refuses leaves the old keys ours until the app ends; there is nothing to do about it.
    #[cfg(target_os = "macos")]
    fn release(&mut self) -> Option<Chord> {
        let (id, chord) = self.held.take()?;
        let _released = self.keys.unregister(id);
        Some(chord)
    }

    #[cfg(windows)]
    fn release(&mut self) -> Option<Chord> {
        let chord = self.held.take()?;
        if let Err(error) = self.keys.unregister(&chord) {
            eprintln!("Ward: the old shortcut was not released: {error}");
        }
        Some(chord)
    }

    #[cfg(target_os = "macos")]
    fn take(&mut self, chord: Chord) -> bool {
        match self.keys.register(&chord) {
            Ok(id) => {
                self.held = Some((id, chord));
                true
            }
            Err(_) => false,
        }
    }

    #[cfg(windows)]
    fn take(&mut self, chord: Chord) -> bool {
        let held = self.keys.register(&chord).is_ok();
        if held {
            self.held = Some(chord);
        }
        held
    }

    /// Moves the shortcut to `chord`. False when another program holds it; the old one then stays.
    pub fn set(&mut self, chord: Chord) -> bool {
        let old = self.release();
        if self.take(chord) {
            return true;
        }
        if let Some(old) = old {
            self.take(old);
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_default_is_a_chord_the_person_could_pick_and_a_bare_key_is_not() {
        for chord in [DEFAULT, "Cmd+Shift+K", "Ctrl+Shift+K", "Alt+Space"] {
            assert!(wanted(chord).is_some(), "{chord}");
        }
        for bare in ["K", "F5", "", "Cmd+", "nonsense"] {
            assert!(wanted(bare).is_none(), "{bare}");
        }
    }
}
