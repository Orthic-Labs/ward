//! `browser.*`: registers the native messaging host installed beside this engine with the user's browsers, so the
//! extension can start it. The rules, the places and the checks are `rightkit_vault_native_host::register`; this file
//! says only where RightPass keeps its files. No method reads or carries vault data, so none needs the vault unlocked.
use std::path::{Path, PathBuf};

use rightkit_job_queue::{CommandSet, JobError, JobResult, Sink};
use rightkit_vault_native_host::identity::manifest_dir;
use rightkit_vault_native_host::register::{self, Locations, RegisterError, Report};
use serde_json::{json, Value};

const STATUS: &str = "browser.status";
const INSTALL: &str = "browser.install";
const REMOVE: &str = "browser.remove";
/// Where the manifests go on Windows, under the app data root. The registry names them there.
const WINDOWS_MANIFESTS: &str = "browser-hosts";

pub struct Browsers {
    data: PathBuf,
    /// The window asked, so a change is allowed. The one-shot command line only reports.
    window: bool,
}

impl Browsers {
    pub fn new(data: &Path, window: bool) -> Browsers {
        Browsers {
            data: data.to_path_buf(),
            window,
        }
    }

    fn locations(&self) -> Result<Locations, RegisterError> {
        let mut locations = Locations::current_user()?;
        locations.manifest_dir = self.data.join(WINDOWS_MANIFESTS);
        Ok(locations)
    }

    fn run(&self, method: &str) -> JobResult<Value> {
        // Browsers know one host by this name. A tester copy that took it over would redirect the owner's extension.
        if method != STATUS && rightpass_protocol::identity() != &rightpass_protocol::INSTALLED {
            return Err(JobError::new(
                "browser_host",
                "only the installed app may change which program the browsers use",
            ));
        }
        let program = std::env::current_exe()
            .and_then(std::fs::canonicalize)
            .map_err(|_| JobError::new("browser_host", "the program could not be located"))?;
        let folder = program
            .parent()
            .ok_or_else(|| JobError::new("browser_host", "the program could not be located"))?;
        let host = folder.join(host_file());
        let done = self.locations().and_then(|locations| match method {
            INSTALL => register::install(&manifest_dir(folder), &host, &locations),
            REMOVE => register::uninstall(&host, &locations),
            _ => register::status(&host, &locations),
        });
        done.map(|report| answer(&report))
            .map_err(|error| JobError::new("browser_host", error.to_string()))
    }
}

fn host_file() -> String {
    let name = rightpass_protocol::BROWSER_HOST_NAME;
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    }
}

fn answer(report: &Report) -> Value {
    let browsers: Vec<Value> = report
        .iter()
        .map(|(browser, outcome)| json!({ "browser": browser.label(), "state": outcome.label() }))
        .collect();
    json!({ "browsers": browsers })
}

impl CommandSet for Browsers {
    fn methods(&self) -> Vec<String> {
        let served: &[&str] = if self.window {
            &[STATUS, INSTALL, REMOVE]
        } else {
            &[STATUS]
        };
        served.iter().map(|method| method.to_string()).collect()
    }

    fn call(&self, method: &str, _: &Value, dry_run: bool, _: &Sink) -> JobResult<Value> {
        if !self.methods().iter().any(|served| served == method) {
            return Err(JobError::new(
                "unknown_method",
                "this caller cannot use that method",
            ));
        }
        if dry_run {
            return Ok(json!({ "dry_run": true, "method": method }));
        }
        self.run(method)
    }
}
