//! RightPass Apple credential provider core: the Rust half of the iOS AutoFill extension and the Apple app.
//!
//! The decisions are in `rightkit-vault-provider`: opening the sealed vault with a root key the host already unwrapped,
//! enrolment, the exact-origin and user checks, the identities, the card and address fills, saving a login, passkey
//! creation and assertion, and password generation. This crate holds only what is RightPass's own:
//!
//! * `layout`: this app's names for its vault file and fields.
//! * `ffi`: the C ABI, the only module with unsafe code, a thin pointer-and-buffer layer over the provider.
//!
//! The C header is `apple/Sources/CRightPassApple/include/rightpass_apple.h`. Nothing here has been built or run on a
//! device. `apple/README.md` lists what must be checked on one.
pub mod ffi;
pub mod layout;
