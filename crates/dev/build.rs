//! Windows loads the dialogs the window uses only for a program whose manifest asks for them. The shipped app's build
//! script gives it one; this tester has its own, or it exits (0xc0000139) before its window opens.

fn main() {
    println!("cargo:rerun-if-changed=windows.manifest");
    #[cfg(all(windows, target_env = "msvc"))]
    {
        let manifest = concat!(env!("CARGO_MANIFEST_DIR"), "\\windows.manifest");
        println!("cargo:rustc-link-arg-bins=/MANIFEST:EMBED");
        println!("cargo:rustc-link-arg-bins=/MANIFESTINPUT:{manifest}");
    }
}
