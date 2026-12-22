//! The disposable target. The test creates a fresh data folder itself and passes its path to the engine and the app
//! through one environment key. The target counts as disposable only when the engine's own `doctor` answer names the
//! tester identity and a data root inside that folder. No flag or environment switch says "this is a test".
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rightkit_qa::config::QaConfig;
use rightkit_qa::engine::{CliOptions, EngineTarget};
use rightkit_qa::process::Tracker;
use rightpass_qa_e2e::{data_root, repo_root, Step};
use serde_json::Value;

/// The environment key that names the data folder. Only the tester build reads it; the installed app ignores it and
/// would use the owner's real data, so the installed app is never driven with a disposable target.
pub const DATA_ROOT_ENV: &str = "RIGHTKIT_QA_DATA_ROOT";
/// The identity the tester build reports. A disposable engine must report it before any vault is written.
pub const DEV_IDENTITY: &str = "rightpass-dev";

const DOCTOR_TIMEOUT: Duration = Duration::from_secs(60);

static COUNTER: AtomicU64 = AtomicU64::new(0);

/// A data folder this test created. Creation fails when the name exists, so no earlier folder is ever adopted.
pub struct Disposable {
    root: PathBuf,
}

impl Disposable {
    /// A new empty folder under `parent`. The name carries the clock, the process id and a counter.
    pub fn create(parent: &Path, label: &str) -> Step<Disposable> {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos());
        let count = COUNTER.fetch_add(1, Ordering::Relaxed);
        let root = parent.join(format!(
            "disposable-{label}-{nanos:x}-{}-{count}",
            std::process::id()
        ));
        std::fs::create_dir(&root)
            .map_err(|error| format!("create the disposable data folder: {error}"))?;
        Ok(Disposable { root })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// The launch environment of the engine and the app: the one key that names this folder.
    pub fn env(&self) -> Vec<(String, String)> {
        vec![(DATA_ROOT_ENV.to_owned(), self.root.display().to_string())]
    }
}

pub fn load_config() -> Step<QaConfig> {
    QaConfig::load(&repo_root().join("rightkit-qa.toml"))
        .map_err(|error| format!("load the QA config: {error:?}"))
}

/// The environment key that names the tester engine. The installed engine is refused, because it ignores the folder key.
const DEV_ENGINE_ENV: &str = "RIGHTPASS_QA_DEV_ENGINE_BINARY";

fn canonical(path: &Path) -> Step<PathBuf> {
    std::fs::canonicalize(path).map_err(|error| format!("resolve {}: {error}", path.display()))
}

/// The tester engine, named by the test operator. Its identity is checked by [`prove`], not assumed. The installed
/// engine from the QA config is refused, so the journeys never reach the owner's real vault through it.
pub fn engine_target() -> Step<EngineTarget> {
    let named = rightpass_qa_env::var_os(DEV_ENGINE_ENV).ok_or_else(|| {
        format!(
            "BLOCKED: set {DEV_ENGINE_ENV} to the tester build's engine; the installed engine ignores the disposable folder, so it is never driven here"
        )
    })?;
    let binary = canonical(Path::new(&named))?;
    let installed = load_config()?
        .engine_binary()
        .map_err(|error| format!("resolve the installed engine: {error}"))?;
    let is_installed = installed
        .as_deref()
        .and_then(|path| canonical(path).ok())
        .is_some_and(|path| path == binary);
    if is_installed {
        return Err(
            "BLOCKED: the named engine is the installed engine; the disposable folder would be ignored".to_owned(),
        );
    }
    Ok(EngineTarget::new(binary))
}

/// Proves from the engine's own report that it serves the tester identity from inside `target`, and that `target` is
/// apart from the owner's real data folder. It runs the one-shot `doctor`, which opens no vault. Every other answer
/// is an error, so the journey stops before anything is typed or written.
pub fn prove(engine: &EngineTarget, target: &Disposable, tracker: &Tracker) -> Step<()> {
    let opts = CliOptions {
        env: target.env(),
        timeout: Some(DOCTOR_TIMEOUT),
        ..Default::default()
    };
    let reply = engine
        .cli(&["doctor".to_owned()], &opts, tracker)
        .map_err(|error| format!("run the engine's doctor: {error}"))?;
    if reply.code != Some(0) {
        return Err(format!(
            "BLOCKED: the engine's doctor exited with {:?}; nothing was typed or written",
            reply.code
        ));
    }
    let identity = reply
        .json
        .get("identity")
        .and_then(Value::as_str)
        .unwrap_or_default();
    if identity != DEV_IDENTITY {
        return Err(format!(
            "BLOCKED: the engine reports no tester identity ({identity:?}, need {DEV_IDENTITY:?}); \
             the installed engine ignores {DATA_ROOT_ENV} and would use the owner's real vault; nothing was typed or written"
        ));
    }
    let reported = reply
        .json
        .get("app_data")
        .and_then(Value::as_str)
        .ok_or_else(|| {
            "BLOCKED: the engine's doctor names no data root; nothing was written".to_owned()
        })?;
    let root = canonical(target.root())?;
    let data = canonical(Path::new(reported))?;
    if !data.starts_with(&root) {
        return Err(
            "BLOCKED: the engine's data root is not the disposable folder; nothing was written"
                .to_owned(),
        );
    }
    let real = canonical(&data_root()?)?;
    if root.starts_with(&real) || real.starts_with(&root) {
        return Err(
            "BLOCKED: the disposable folder overlaps the owner's real data; nothing was written"
                .to_owned(),
        );
    }
    Ok(())
}
