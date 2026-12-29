//! Puts the package identity into `ward-passkey-provider.exe`: the side-by-side manifest that ties the program in
//! Ward's install folder to the identity package (`packaging/windows/AppxManifest.xml`). Without it Windows gives the
//! process no identity and refuses the passkey registration call.

/// What Cargo tells a build script about the build. Not the app's environment.
#[expect(
    clippy::disallowed_methods,
    reason = "CARGO_* values exist only as the build script's environment"
)]
fn var(name: &str) -> String {
    std::env::var(name).unwrap_or_default()
}

fn main() {
    let manifest = "../../packaging/windows/ward-passkey-provider.exe.manifest";
    println!("cargo:rerun-if-changed={manifest}");
    println!("cargo:rerun-if-changed=build.rs");
    // Only the MSVC linker embeds manifests, and only the program needs one, not the tests.
    if var("CARGO_CFG_TARGET_OS") == "windows" && var("CARGO_CFG_TARGET_ENV") == "msvc" {
        println!("cargo:rustc-link-arg-bins=/MANIFEST:EMBED");
        println!(
            "cargo:rustc-link-arg-bins=/MANIFESTINPUT:{}/{manifest}",
            var("CARGO_MANIFEST_DIR")
        );
    }
}
