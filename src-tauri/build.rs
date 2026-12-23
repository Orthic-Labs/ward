fn main() {
    // A plain check or test (Tauri dev mode) must not require the staged sidecar binary.
    rightkit_build_script::tauri::relax_dev_sidecars(tauri_build::is_dev());
    tauri_build::build()
}
