//! RightPass Android provider core (W2-05), and the phone calls of the Android app.
//!
//! The Android app has two system entry points that must work on a cold start, without the main app: a Credential
//! Manager provider service (passkeys and passwords) and an Autofill service (passwords, older systems and apps that have
//! not adopted Credential Manager). Both are Kotlin. This crate is the Rust side they call over JNI.
//!
//! What it is, and is not:
//!
//! * It is RightKit's JNI boundary (`rightkit_android::export_vault_jni!`) over `rightkit_vault_provider`, which makes
//!   every decision: who is calling, the matcher, the passkey core, enrolment, generation, the card and address fills and
//!   the vault file. This crate adds only the app's names (`layout`).
//! * It keeps **no state between calls**: no unlocked vault, no key, no cache. Every call that touches the vault opens
//!   the file, unlocks it with the 32-byte root key the Kotlin side was given by the Android Keystore after a
//!   `BiometricPrompt` (auth-per-use key), does its work, persists what changed, and drops everything.
//! * The app's part is `layout`; `jni_boundary` expands the exports and is the only file without
//!   `#![forbid(unsafe_code)]` besides this one.
//!
//! Compile status: written without a toolchain. Nothing here has been built or run. `android/README.md` lists what
//! needs a device.
pub mod jni_boundary;
pub mod layout;
