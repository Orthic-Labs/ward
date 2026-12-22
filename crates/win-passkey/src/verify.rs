//! The key-blob classification, the request digest and the signature bounds live in `rightkit_passkeys::plugin::verify`.
//! This module re-exports them so the Windows signature call (`win/bcrypt.rs`, `win/hello.rs`) keeps its paths. It holds
//! no logic.

pub use rightkit_passkeys::plugin::verify::{
    key_kind, request_digest, signature_in_bounds, KeyKind, MAX_SIGNATURE_BYTES, PSS_SALT_BYTES,
};
