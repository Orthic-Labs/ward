//! The JNI boundary: the only file of this crate with exported native symbols.
//!
//! The exports are RightKit's `export_vault_jni!`, expanded in this crate so they are items of the app's one cdylib. It
//! also re-exports `RightKitNative.nativeInit`, which `RightKit.init(..., libraryName = "rightpass_android_ffi")` looks up
//! in `librightpass_android_ffi.so`. UNVERIFIED on a device build (rightkit-android's README says the same).
//!
//! The Kotlin counterpart is RightKit's `com.orthiclabs.rightkit.android.vault.NativeVault`, so the symbols are
//! `Java_com_orthiclabs_rightkit_android_vault_NativeVault_<method>`. The crate pin and the Gradle module must come from the
//! same rightkit-android version. The methods, what they answer and how secrets are wiped are documented in
//! rightkit-android's `vault_exports`.
//!
//! The macro writes the `#[no_mangle]` items, which count as unsafe code; that is why this crate cannot take the
//! workspace's `unsafe_code = "forbid"` (see the note in `Cargo.toml`) and why every other file of the crate forbids unsafe
//! code by its own attribute.

rightkit_android::export_vault_jni!(rightkit_vault_provider::Layout::standard);
