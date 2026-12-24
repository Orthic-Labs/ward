//! Windows loads the dialogs the window uses only for a program whose manifest asks for them. The shipped app's build
//! script gives it one; this tester has its own, or it exits (0xc0000139) before its window opens.

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    rightkit_build_script::link_secondary_bin();
}
