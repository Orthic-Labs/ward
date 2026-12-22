//! The CTAP2 response encoding lives in `rightkit_passkeys::plugin::response`, and the AAGUID is the package's own
//! (`rightkit_passkeys::AAGUID`), so the check in the engine cross-check and the value the OS registers cannot drift.
//! This module re-exports them and keeps the one platform setting: the response framing.

pub use rightkit_passkeys::plugin::response::{
    authenticator_info, get_assertion_response, make_credential_response, ResponseFraming,
};
pub use rightkit_passkeys::AAGUID;

/// The framing this build uses. One place to flip after the first device test (ASSUMPTION A2 in the package).
pub const FRAMING: ResponseFraming = ResponseFraming::Bare;
