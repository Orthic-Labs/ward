//! RightPass's native QA helpers. Every journey drives the installed app through the owner door of its
//! rightkit-control service (ADR-0005): eyes (DOM, accessibility, screenshot) and hands (pointer, keys) only, no
//! script and no private command. State the window cannot show is read from the app's data folder, which
//! rightkit-qa's snapshot covers and restores.
pub mod support;

use std::path::PathBuf;
use std::time::Duration;

use rightkit_qa::config::QaConfig;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::owner_launch::OwnerLaunch;

pub use rightkit_qa::app_driver::{check, must, wait_until, AppDriver, LegalGate, Step};
pub use rightkit_qa::owner::{Locator, WaitSpec};

pub const UI: Duration = Duration::from_secs(30);

#[cfg(target_os = "macos")]
pub const PLATFORM: &str = "platform:darwin";
#[cfg(not(target_os = "macos"))]
pub const PLATFORM: &str = "platform:windows";

/// The app id the owner door reports (`rightkit_control::builder("rightpass")`).
const APP: &str = "rightpass";
const LOCK_FILE: &str = "rightpass-native-e2e.lock";
pub const ROOT: &str = "#root";

pub const LEGAL: LegalGate<'static> = LegalGate {
    gate: "[data-testid=\"onboarding-legal\"]",
    agree: "[data-testid=\"onboarding-legal\"] .rk-legal-gate__agree",
    eligibility: "input[name=\"rk-legal-gate-eligibility\"][value=\"individual\"]",
    checkbox: ".rk-legal-gate__checkbox-row input",
};
pub const SETUP_FINISH: &str = "[data-testid=\"onboarding\"] footer button:last-child";
pub const PLATFORM_TEXT: &str = "[data-testid=\"platform\"]";
pub const RUN_DOCTOR: &str = "[data-testid=\"run-doctor\"]";
pub const DOCTOR_TEXT: &str = "[data-testid=\"doctor\"]";

pub fn repo_root() -> PathBuf {
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    manifest
        .parent()
        .map_or(manifest.clone(), |p| p.to_path_buf())
}

pub fn qa_config() -> Step<QaConfig> {
    QaConfig::load(&repo_root().join("rightkit-qa.toml"))
        .map_err(|error| format!("load the QA config: {error:?}"))
}

pub fn harness() -> Step<Harness> {
    Harness::for_real_data(
        APP,
        repo_root(),
        &repo_root().join("rightkit-qa.toml"),
        std::env::temp_dir().join(LOCK_FILE),
        Duration::from_secs(60 * 60),
    )
    .map_err(|error| format!("the rightkit-qa harness: {error}"))
}

/// The folder under the app's data folder that holds its private data (`rightpass_protocol::app_data_root`).
const DATA_DIR: &str = "data";

/// The app's private data root, under the folder the `[snapshot]` resolves.
pub fn data_root() -> Step<PathBuf> {
    qa_config()?
        .real_data_subdir(DATA_DIR)
        .map_err(|error| format!("resolve the app's data folder: {error:?}"))
}

/// The text of a file in the app's data root, or `None` when it does not exist.
pub fn data_file(name: &str) -> Step<Option<String>> {
    qa_config()?
        .read_real_data_file(DATA_DIR, name)
        .map_err(|error| error.to_string())
}

/// The installed app, hidden and muted, ready once `#root` has content.
pub fn launch_app(sc: &Scenario) -> Step<AppDriver> {
    let config = qa_config()?;
    let spec = OwnerLaunch::from_config(&config, sc.scratch("run"))
        .map_err(|error| format!("resolve the installed app: {error}"))?
        .hidden(true)
        .mute(true)
        .fresh_start(false)
        .ready(Locator::css("#root *"));
    Ok(AppDriver::launch(spec, sc.tracker(), UI)?.page_text_in_errors())
}
