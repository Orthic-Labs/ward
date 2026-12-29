//! Which service is the plugin's Ward engine and who may answer for it. The connection itself is
//! `rightkit_passkeys::plugin::daemon`; what is asked and how an answer is read is `plugin::engine`.
//!
//! The engine hosts the endpoint as a second local service, [`ward_protocol::passkey_service`], beside the vault
//! broker. It is not a label on the broker: the broker's window, CLI and agent method lists belong to the published
//! vault crate and have no place for a provider, and giving the provider the window label would hand it `reveal`.
//! The engine admits only a caller signed by the Ward owner identity that is also the provider executable
//! installed beside it, and only the four methods below.

#![forbid(unsafe_code)]

use std::time::Duration;

use rightkit_passkeys::plugin::daemon::{DaemonEngine, DaemonEngineOptions};
use rightkit_passkeys::plugin::engine::{parse_status, Engine, EngineFailure, Methods};
use rightkit_vault_engine::passkey::METHODS as SERVED;
use serde_json::{json, Value};
use ward_protocol::PASSKEY_APP;

/// The engine's names for the four calls a ceremony makes.
pub const METHODS: Methods = Methods::VAULT;
// The endpoint serves at least the ceremony's four.
const _: () = assert!(SERVED.len() >= 4);

/// The engine's device unlock: the engine itself asks Windows Hello, and answers `{unlocked}`.
pub const UNLOCK: &str = "vault.passkey.unlock";
/// `DaemonEngine` sends only the names in its [`Methods`], so the unlock has a connection that can send nothing else.
const UNLOCK_ONLY: Methods = Methods {
    status: UNLOCK,
    list: UNLOCK,
    create: UNLOCK,
    get: UNLOCK,
};

/// Bound on connecting and on each call.
pub const CALL_DEADLINE: Duration = Duration::from_secs(30);
/// Bound on the unlock, which waits for the person to answer Windows Hello.
pub const UNLOCK_DEADLINE: Duration = Duration::from_secs(120);

/// The engine, unlocked on demand when a sign-in finds the vault locked.
///
/// Only the list call does this. A ceremony makes it after the OS signature on the request verified, so nothing but a
/// real Windows request raises a prompt. The status call passes through untouched: Windows polls it for the lock state
/// (`GetLockStatus`), and it cannot be told apart from the check before a new passkey, so creating a passkey still needs
/// an unlocked vault.
pub struct Unlocking<E, U> {
    pub engine: E,
    pub unlock: U,
}

impl<E: Engine, U: Engine> Engine for Unlocking<E, U> {
    fn call(&self, method: &str, params: Value) -> Result<Value, EngineFailure> {
        if method != METHODS.list {
            return self.engine.call(method, params);
        }
        match self.engine.call(method, params.clone()) {
            Err(EngineFailure::Locked) => {
                let unlocked = self
                    .unlock
                    .call(UNLOCK, json!({}))
                    .and_then(|answer| parse_status(&answer));
                // A declined or failed unlock is still a locked vault.
                if unlocked != Ok(true) {
                    return Err(EngineFailure::Locked);
                }
                self.engine.call(method, params)
            }
            answer => answer,
        }
    }
}

fn connection(methods: Methods, deadline: Duration) -> Result<DaemonEngine, EngineFailure> {
    let suite = ward_protocol::app_suite().map_err(|_| EngineFailure::Unavailable)?;
    DaemonEngine::new(DaemonEngineOptions {
        service: ward_protocol::passkey_service(),
        app: PASSKEY_APP.to_string(),
        program: ward_protocol::ENGINE_NAME.to_string(),
        methods,
        suite,
        deadline,
    })
}

/// The connections to the `ward-engine` executable installed beside this one.
pub fn engine() -> Result<Unlocking<DaemonEngine, DaemonEngine>, EngineFailure> {
    Ok(Unlocking {
        engine: connection(METHODS, CALL_DEADLINE)?,
        unlock: connection(UNLOCK_ONLY, UNLOCK_DEADLINE)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    use std::cell::RefCell;
    use std::sync::Mutex;

    /// Answers in the order given and remembers what it was asked.
    struct Scripted {
        answers: Mutex<RefCell<Vec<Result<Value, EngineFailure>>>>,
        asked: Mutex<Vec<String>>,
    }

    impl Scripted {
        fn new(answers: &[Result<Value, EngineFailure>]) -> Self {
            Scripted {
                answers: Mutex::new(RefCell::new(answers.to_vec())),
                asked: Mutex::new(Vec::new()),
            }
        }

        fn asked(&self) -> Vec<String> {
            self.asked.lock().unwrap().clone()
        }
    }

    impl Engine for Scripted {
        fn call(&self, method: &str, _params: Value) -> Result<Value, EngineFailure> {
            self.asked.lock().unwrap().push(method.to_string());
            self.answers.lock().unwrap().borrow_mut().remove(0)
        }
    }

    // rk-test: pure
    #[test]
    fn a_locked_sign_in_unlocks_once_and_asks_again() {
        let listed = json!({ "candidates": [] });
        let subject = Unlocking {
            engine: Scripted::new(&[Err(EngineFailure::Locked), Ok(listed.clone())]),
            unlock: Scripted::new(&[Ok(json!({ "unlocked": true }))]),
        };
        assert_eq!(subject.call(METHODS.list, json!({})), Ok(listed));
        assert_eq!(subject.engine.asked(), [METHODS.list, METHODS.list]);
        assert_eq!(subject.unlock.asked(), [UNLOCK]);
    }

    // rk-test: pure
    #[test]
    fn an_unlock_that_did_not_happen_leaves_the_vault_locked() {
        for answer in [
            Err(EngineFailure::Refused),
            Err(EngineFailure::Transport),
            Ok(json!({ "unlocked": false })),
            Ok(json!({})),
        ] {
            let subject = Unlocking {
                engine: Scripted::new(&[Err(EngineFailure::Locked)]),
                unlock: Scripted::new(&[answer]),
            };
            assert_eq!(
                subject.call(METHODS.list, json!({})),
                Err(EngineFailure::Locked)
            );
            assert_eq!(subject.engine.asked(), [METHODS.list]);
        }
    }

    // rk-test: pure
    #[test]
    fn nothing_but_a_locked_list_raises_a_prompt() {
        for method in [METHODS.status, METHODS.create, METHODS.get] {
            let subject = Unlocking {
                engine: Scripted::new(&[Err(EngineFailure::Locked)]),
                unlock: Scripted::new(&[]),
            };
            assert_eq!(subject.call(method, json!({})), Err(EngineFailure::Locked));
            assert!(subject.unlock.asked().is_empty());
        }
        let subject = Unlocking {
            engine: Scripted::new(&[Err(EngineFailure::NoCredential)]),
            unlock: Scripted::new(&[]),
        };
        assert_eq!(
            subject.call(METHODS.list, json!({})),
            Err(EngineFailure::NoCredential)
        );
        assert!(subject.unlock.asked().is_empty());
    }

    /// The names sent are the names the engine serves, in the same order.
    // rk-test: contract
    #[test]
    fn the_provider_sends_only_the_names_the_engine_serves() {
        assert_eq!(SERVED.get(..4), Some(&METHODS.all()[..]));
        assert_eq!(UNLOCK_ONLY.all(), [UNLOCK; 4]);
    }
}
