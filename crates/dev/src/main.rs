//! The app with tester controls attached, on the tester identity.
#![cfg_attr(windows, windows_subsystem = "windows")]

use rightpass::{Builder, StartupExtension};

struct DevEntry;

impl StartupExtension for DevEntry {
    fn attach(&self, builder: Builder) -> Builder {
        builder.plugin(rightkit_control::builder::<tauri::Wry>("rightpass").build())
    }
}

fn main() {
    rightpass_dev::become_dev();
    rightpass::run(&DevEntry);
}
