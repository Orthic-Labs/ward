//! Puts the package identity into `ward-passkey-provider.exe`: the side-by-side manifest that ties the program in
//! Ward's install folder to the identity package (`packaging/windows/AppxManifest.xml`). Without it Windows gives the
//! process no identity and refuses the passkey registration call.

fn main() {
    let manifest = "../../packaging/windows/ward-passkey-provider.exe.manifest";
    println!("cargo:rerun-if-changed={manifest}");
    println!("cargo:rerun-if-changed=build.rs");
    // Only the MSVC linker embeds manifests, and only the program needs one, not the tests.
    if rightkit_build_script::env::target_os().as_deref() == Some("windows")
        && cfg!(target_env = "msvc")
    {
        if let Ok(dir) = rightkit_build_script::env::manifest_dir() {
            println!("cargo:rustc-link-arg-bins=/MANIFEST:EMBED");
            println!(
                "cargo:rustc-link-arg-bins=/MANIFESTINPUT:{}",
                dir.join(manifest).display()
            );
        }
    }
}
