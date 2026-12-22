//! The app's owner door, launched on a disposable folder. The installed copy is never used here: it ignores the folder
//! key and would open the owner's real vault. The test operator names the tester build's executable instead, and the
//! launch refuses the installed path.
use std::ops::Deref;
use std::path::{Path, PathBuf};

use crate::{wait_until, Locator, Step, WaitSpec, UI};
use rightkit_qa::harness::Scenario;
use rightkit_qa::owner::{ClickOpts, WaitState, WaitTarget};
use rightkit_qa::owner_launch::{installed_binary, OwnerLaunch, QuitReport, RunningApp};

use super::disposable::{load_config, Disposable};

const APP: &str = "rightpass";
const DEV_UI_BINARY_ENV: &str = "RIGHTPASS_QA_DEV_UI_BINARY";
const ROOT: &str = "#root";

pub const LEGAL_GATE: &str = "[data-testid=\"onboarding-legal\"]";
pub const LEGAL_AGREE: &str = "[data-testid=\"onboarding-legal\"] .rk-legal-gate__agree";
pub const LEGAL_INDIVIDUAL: &str =
    "input[name=\"rk-legal-gate-eligibility\"][value=\"individual\"]";
pub const LEGAL_CHECKBOX: &str = ".rk-legal-gate__checkbox-row input";
pub const SETUP_FINISH: &str = "[data-testid=\"onboarding\"] footer button:last-child";
pub const UNLOCK_PASSWORD: &str = "[data-testid=\"unlock-password\"]";
pub const UNLOCK_SUBMIT: &str = "[data-testid=\"unlock-submit\"]";
pub const UNLOCK_ERROR: &str = "[data-testid=\"unlock-error\"]";
pub const VAULT_SEARCH: &str = "[data-testid=\"vault-search\"]";
pub const ITEM_ROW: &str = "[data-testid=\"item-row\"]";

fn canonical(path: &Path) -> Step<PathBuf> {
    std::fs::canonicalize(path).map_err(|error| format!("resolve {}: {error}", path.display()))
}

/// The tester build's executable, from the test operator's environment. Refused when it is the installed app.
pub fn dev_ui_binary() -> Step<PathBuf> {
    let named = rightpass_qa_env::var_os(DEV_UI_BINARY_ENV).ok_or_else(|| {
        format!(
            "BLOCKED: set {DEV_UI_BINARY_ENV} to the tester build's executable; \
             the installed app ignores the disposable folder, so it is never driven here"
        )
    })?;
    let binary = PathBuf::from(named);
    let installed = installed_binary(&load_config()?)
        .map_err(|error| format!("resolve the installed app: {error}"))?;
    if canonical(&binary)? == canonical(&installed)? {
        return Err(
            "BLOCKED: the named binary is the installed app; the disposable folder would be ignored"
                .to_owned(),
        );
    }
    Ok(binary)
}

pub struct DevApp {
    running: RunningApp,
}

impl Deref for DevApp {
    type Target = RunningApp;

    fn deref(&self) -> &RunningApp {
        &self.running
    }
}

impl DevApp {
    /// The tester build, hidden and muted, on `target`'s folder. Nothing is typed before `prove` has passed.
    pub fn launch(sc: &Scenario, target: &Disposable) -> Step<DevApp> {
        let config = load_config()?;
        let mut spec = OwnerLaunch::new(APP, dev_ui_binary()?, sc.scratch("run"));
        spec.product_dirs = config.installed_product_dirs();
        let spec = spec
            .hidden(true)
            .mute(true)
            .fresh_start(false)
            .ready(Locator::css("#root *"))
            .env(target.env(), Vec::new());
        let running = RunningApp::launch(spec, sc.tracker())
            .map_err(|error| format!("launch the app: {error}"))?;
        Ok(DevApp { running })
    }

    pub fn count(&self, css: &str) -> Step<u64> {
        let locator = Locator::css(css);
        self.running
            .dom(&locator, false, None)
            .map(|reply| reply.count)
            .map_err(|error| format!("read {}: {error}", locator.describe()))
    }

    /// The text of the first element at `css`. The caller decides what it does with the text; it is never printed here.
    pub fn text_of(&self, css: &str) -> Step<String> {
        let locator = Locator::css(css);
        self.running
            .dom(&locator, false, None)
            .map_err(|error| format!("read {}: {error}", locator.describe()))?
            .matches
            .into_iter()
            .next()
            .map(|found| found.text)
            .ok_or_else(|| format!("{} is not on the page", locator.describe()))
    }

    pub fn press(&self, css: &str) -> Step<()> {
        let locator = Locator::css(css);
        self.running
            .click(&locator, &ClickOpts::default(), None)
            .map_err(|error| format!("click {}: {error}", locator.describe()))
    }

    pub fn wait_present(&self, css: &str) -> Step<()> {
        self.wait_ui(WaitSpec::new(
            WaitTarget::One(Locator::css(css)),
            WaitState::Present,
        ))
    }

    pub fn wait_root_text(&self) -> Step<()> {
        self.wait_ui(WaitSpec::text_non_empty(Locator::css(ROOT)))
    }

    pub fn wait_ui(&self, spec: WaitSpec) -> Step<()> {
        let spec = spec.timeout(UI);
        // The page text is not added to the error: a wait that fails while a secret is on screen must not print it.
        self.running
            .wait_for(&spec, None)
            .map(|_| ())
            .map_err(|error| error.to_string())
    }

    /// The first-run legal gate, when the disposable folder has none yet: the same steps the first-run journey takes.
    pub fn accept_legal_gate_if_shown(&self) -> Step<()> {
        if self.count(LEGAL_GATE)? == 0 {
            return Ok(());
        }
        self.wait_present(LEGAL_AGREE)?;
        for css in [LEGAL_INDIVIDUAL, LEGAL_CHECKBOX] {
            self.press(css)?;
            self.wait_ui(WaitSpec::new(
                WaitTarget::One(Locator::css(css)),
                WaitState::Checked,
            ))?;
        }
        self.press(LEGAL_AGREE)?;
        wait_until("the legal gate to close", UI, || {
            Ok((self.count(LEGAL_GATE)? == 0).then_some(()))
        })?;
        self.wait_present(SETUP_FINISH)?;
        self.press(SETUP_FINISH)
    }

    pub fn assert_healthy(&self) -> Step<()> {
        let health = self
            .running
            .health(None)
            .map_err(|error| format!("owner door health: {error}"))?;
        if !health.owner_session {
            return Err("the owner door did not report an owner session".to_owned());
        }
        if health.app != APP {
            return Err(format!(
                "the owner door answers for `{}`, not `{APP}`",
                health.app
            ));
        }
        Ok(())
    }

    /// The app's own log file, in its run folder.
    pub fn log_path(&self) -> PathBuf {
        self.running.log_path().to_path_buf()
    }

    /// The run folder the launch used: the app's log and token file sit in it.
    pub fn run_dir(&self) -> PathBuf {
        self.running.spec().run_dir.clone()
    }

    pub fn stop_checked(&mut self) -> Step<QuitReport> {
        let report = self
            .running
            .quit()
            .map_err(|error| format!("stop the app: {error}"))?;
        if !(report.process_gone && report.endpoint_closed) {
            return Err(format!(
                "app pid {} not fully stopped (process_gone={}, endpoint_closed={})",
                report.pid, report.process_gone, report.endpoint_closed
            ));
        }
        Ok(report)
    }
}
