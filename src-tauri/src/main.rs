// Unconditional: a dev build has debug assertions on (the single Cargo `dev` profile), and an installed dev app
// must not open a console window. The attribute only has an effect on Windows targets.
#![windows_subsystem = "windows"]

fn main() {
    // After an update this program is also the restart helper, which must end before anything else starts.
    if let Some(code) = rightkit_tauri_shell::relaunch::dispatch(&rightpass::relaunch_protocol()) {
        std::process::exit(code);
    }
    rightpass::run(&rightpass::NoExtension);
}
