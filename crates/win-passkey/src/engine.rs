//! Which service is the plugin's RightPass engine and who may answer for it. The connection itself is
//! `rightkit_passkeys::plugin::daemon`; what is asked and how an answer is read is `plugin::engine`.
//!
//! The engine hosts the endpoint as a second local service, [`rightpass_protocol::passkey_service`], beside the vault
//! broker. It is not a label on the broker: the broker's window, CLI and agent method lists belong to the published
//! vault crate and have no place for a provider, and giving the provider the window label would hand it `reveal`.
//! The engine admits only a caller signed by the RightPass owner identity that is also the provider executable
//! installed beside it, and only the four methods below.

#![forbid(unsafe_code)]

use std::time::Duration;

use rightkit_passkeys::plugin::daemon::{DaemonEngine, DaemonEngineOptions};
use rightkit_passkeys::plugin::engine::{EngineFailure, Methods};
use rightpass_protocol::{
    PASSKEY_APP, PASSKEY_METHOD_CREATE, PASSKEY_METHOD_GET, PASSKEY_METHOD_LIST,
    PASSKEY_METHOD_STATUS,
};

/// The engine's names for the four calls a ceremony makes. Nothing else is ever sent.
pub const METHODS: Methods = Methods {
    status: PASSKEY_METHOD_STATUS,
    list: PASSKEY_METHOD_LIST,
    create: PASSKEY_METHOD_CREATE,
    get: PASSKEY_METHOD_GET,
};
// A method added to the endpoint's list must be given a place above.
const _: () = assert!(rightpass_protocol::PASSKEY_METHODS.len() == 4);

/// Bound on connecting and on each call.
pub const CALL_DEADLINE: Duration = Duration::from_secs(30);

/// The connection to the `rightpass-engine` executable installed beside this one.
pub fn engine() -> Result<DaemonEngine, EngineFailure> {
    let suite = rightpass_protocol::app_suite().map_err(|_| EngineFailure::Unavailable)?;
    DaemonEngine::new(DaemonEngineOptions {
        service: rightpass_protocol::passkey_service(),
        app: PASSKEY_APP.to_string(),
        program: rightpass_protocol::ENGINE_NAME.to_string(),
        methods: METHODS,
        suite,
        deadline: CALL_DEADLINE,
    })
}
