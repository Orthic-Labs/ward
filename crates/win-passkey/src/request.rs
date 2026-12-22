//! The CTAP2 `authenticatorMakeCredential` and `authenticatorGetAssertion` decoding lives in
//! `rightkit_passkeys::plugin::request`. This module re-exports it so the ceremony and the COM glue keep their paths.
//! It holds no logic.

pub use rightkit_passkeys::plugin::request::{
    decode_get_assertion, decode_make_credential, GetAssertionRequest, MakeCredentialRequest,
    RequestError, UserEntity, MAX_REQUEST_BYTES,
};
