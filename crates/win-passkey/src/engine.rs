//! The plugin's verified connection to the RightPass engine. What is asked and how an answer is read is
//! `rightkit_passkeys::plugin::engine`; this file says which service that is and who may answer for it.
//!
//! The engine hosts the endpoint as a second local service, [`rightpass_protocol::passkey_service`], beside the vault
//! broker. It is not a label on the broker: the broker's window, CLI and agent method lists belong to the published
//! vault crate and have no place for a provider, and giving the provider the window label would hand it `reveal`.
//! The engine admits only a caller signed by the RightPass owner identity that is also the provider executable
//! installed beside it, and only the four methods below.
use std::sync::Mutex;
use std::time::Duration;

use rightkit_daemon::{
    Client, ClientConfig, ConnectError, HostExpectation, ServiceError, ERROR_CONNECTION_CLOSED,
    ERROR_FORBIDDEN, ERROR_NOT_ALLOWED, ERROR_UNAUTHENTICATED, ERROR_UNAVAILABLE,
};
use rightkit_passkeys::plugin::engine::{Engine, EngineFailure, Methods};
use rightpass_protocol::{
    PASSKEY_APP, PASSKEY_METHODS, PASSKEY_METHOD_CREATE, PASSKEY_METHOD_GET, PASSKEY_METHOD_LIST,
    PASSKEY_METHOD_STATUS,
};
use serde_json::Value;

/// The engine's names for the four calls a ceremony makes.
pub const METHODS: Methods = Methods {
    status: PASSKEY_METHOD_STATUS,
    list: PASSKEY_METHOD_LIST,
    create: PASSKEY_METHOD_CREATE,
    get: PASSKEY_METHOD_GET,
};
// The endpoint serves these four and nothing else.
const _: () = assert!(PASSKEY_METHODS.len() == 4);

/// Bound on connecting and on each call.
pub const CALL_DEADLINE: Duration = Duration::from_secs(30);

pub fn classify(error: &ServiceError) -> EngineFailure {
    match error.code.as_str() {
        "locked" | "no_vault" => EngineFailure::Locked,
        "credential_excluded" => EngineFailure::Excluded,
        "no_credential" => EngineFailure::NoCredential,
        "unsupported_algorithm" => EngineFailure::UnsupportedAlgorithm,
        "denied" | ERROR_FORBIDDEN | ERROR_NOT_ALLOWED | ERROR_UNAUTHENTICATED => {
            EngineFailure::Refused
        }
        "invalid" => EngineFailure::Invalid,
        ERROR_UNAVAILABLE | ERROR_CONNECTION_CLOSED => EngineFailure::Unavailable,
        _ => EngineFailure::Transport,
    }
}

/// One verified `rightkit-daemon` connection to the engine, one call at a time, reconnected on demand.
pub struct DaemonEngine {
    config: ClientConfig,
    expect: HostExpectation,
    client: Mutex<Option<Client>>,
}

fn engine_file() -> String {
    if cfg!(windows) {
        format!("{}.exe", rightpass_protocol::ENGINE_NAME)
    } else {
        rightpass_protocol::ENGINE_NAME.to_string()
    }
}

impl DaemonEngine {
    /// Nothing connects until the first call. The host must be the `rightpass-engine` executable installed beside
    /// this one: the OS identifies it before any byte is sent.
    pub fn new() -> Result<Self, EngineFailure> {
        let suite = rightpass_protocol::app_suite().map_err(|_| EngineFailure::Unavailable)?;
        let expect = HostExpectation::sibling_executable(engine_file())
            .map_err(|_| EngineFailure::HostIdentity)?;
        let config = ClientConfig::new(
            rightpass_protocol::passkey_service(),
            PASSKEY_APP.to_string(),
        )
        .deadline(Some(CALL_DEADLINE))
        .ignore_env_overrides(true)
        .suite(suite);
        Ok(DaemonEngine {
            config,
            expect,
            client: Mutex::new(None),
        })
    }
}

impl Engine for DaemonEngine {
    fn call(&self, method: &str, params: Value) -> Result<Value, EngineFailure> {
        if !PASSKEY_METHODS.contains(&method) {
            return Err(EngineFailure::Refused);
        }
        let mut slot = self.client.lock().unwrap_or_else(|e| e.into_inner());
        let live = slot.as_ref().is_some_and(|client| !client.is_closed());
        if !live {
            *slot = None;
            match Client::connect_expecting(&self.config, &self.expect) {
                Ok(client) => *slot = Some(client),
                Err(ConnectError::Service(error)) => return Err(classify(&error)),
                // Something answered and it was the wrong program: never reported as "unavailable".
                Err(_) => return Err(EngineFailure::HostIdentity),
            }
        }
        match slot.as_ref() {
            Some(client) => client.call(method, params).map_err(|e| classify(&e)),
            None => Err(EngineFailure::Unavailable),
        }
    }
}
