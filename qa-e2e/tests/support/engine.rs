//! The vault commands the tests send to the engine over its sidecar. Each run starts one engine on a folder that
//! `disposable::prove` has already checked; nothing here names a data folder of its own.
use std::path::Path;
use std::time::Duration;

use rightkit_qa::engine::{CliOptions, EngineTarget, Sidecar};
use rightkit_qa::process::Tracker;
use rightpass_qa_e2e::Step;
use serde_json::{json, Value};

const COMMAND_TIMEOUT: Duration = Duration::from_secs(60);

pub struct Engine {
    sidecar: Sidecar,
}

impl Engine {
    /// Starts the engine with the disposable folder's environment. Its stderr goes to `spill` as it arrives, so a leak
    /// scan reads all of it rather than the in-memory tail.
    pub fn start(
        target: &EngineTarget,
        env: Vec<(String, String)>,
        tracker: &Tracker,
        spill: &Path,
    ) -> Step<Engine> {
        let opts = CliOptions {
            env,
            ..Default::default()
        };
        let sidecar = target
            .start_sidecar_spilling(&opts, tracker, spill)
            .map_err(|error| format!("start the engine: {error}"))?;
        Ok(Engine { sidecar })
    }

    /// The engine process id, for the memory figure of the engine itself.
    pub fn pid(&self) -> u32 {
        self.sidecar.pid
    }

    fn command(&mut self, name: &str, input: Value) -> Step<Value> {
        self.sidecar
            .command(name, input, COMMAND_TIMEOUT)
            .map_err(|error| format!("{name}: {error}"))
    }

    /// Creates the vault under `password` and returns the Emergency Kit Secret Key from the reply. The caller must not
    /// print it.
    pub fn create_vault(&mut self, password: &str) -> Step<String> {
        let reply = self.command("vault.create", json!({ "password": password }))?;
        reply
            .get("secret_key")
            .and_then(Value::as_str)
            .map(str::to_owned)
            .ok_or_else(|| "vault.create answered without a Secret Key".to_owned())
    }

    /// Saves one login in the Personal collection.
    pub fn save_login(
        &mut self,
        title: &str,
        username: &str,
        url: &str,
        password: &str,
    ) -> Step<()> {
        self.command(
            "vault.save",
            json!({
                "collection": "Personal",
                "kind": "login",
                "title": title,
                "username": username,
                "origins": [url],
                "fields": {},
                "secrets": { "password": password },
            }),
        )
        .map(|_| ())
    }

    /// The item summaries that match `text`. The engine returns summaries only, never a secret.
    pub fn search(&mut self, text: &str) -> Step<Vec<Value>> {
        let reply = self.command("vault.search", json!({ "query": { "text": text } }))?;
        reply
            .get("items")
            .and_then(Value::as_array)
            .cloned()
            .ok_or_else(|| "vault.search answered without items".to_owned())
    }

    pub fn lock(&mut self) -> Step<()> {
        self.command("vault.lock", json!({})).map(|_| ())
    }

    /// Stops the engine. Anything but a clean exit is an error, because the next launch would share the vault file
    /// with a process that did not finish.
    pub fn stop(&mut self) -> Step<()> {
        match self.sidecar.close() {
            Some(0) => Ok(()),
            code => Err(format!("the engine did not stop cleanly: exit {code:?}")),
        }
    }
}
