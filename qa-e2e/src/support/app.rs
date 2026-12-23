//! The app's owner door, launched on a disposable folder. The installed copy is never used here: it ignores the folder
//! key and would open the owner's real vault. The test operator names the tester build's executable instead, and the
//! launch refuses the installed path.
use std::path::PathBuf;

use crate::{qa_config, AppDriver, Locator, Step, APP, UI};
use rightkit_qa::disposable::Disposable;
use rightkit_qa::harness::Scenario;
use rightkit_qa::owner_launch::{tester_binary, OwnerLaunch};

use super::disposable::DATA_ROOT_ENV;

const DEV_UI_BINARY_ENV: &str = "RIGHTPASS_QA_DEV_UI_BINARY";

pub const UNLOCK_PASSWORD: &str = "[data-testid=\"unlock-password\"]";
pub const UNLOCK_SUBMIT: &str = "[data-testid=\"unlock-submit\"]";
pub const UNLOCK_ERROR: &str = "[data-testid=\"unlock-error\"]";
pub const VAULT_SEARCH: &str = "[data-testid=\"vault-search\"]";
pub const ITEM_ROW: &str = "[data-testid=\"item-row\"]";

/// The tester build's executable, from the test operator's environment. Refused when it is the installed app.
pub fn dev_ui_binary() -> Step<PathBuf> {
    tester_binary(
        &qa_config()?,
        DEV_UI_BINARY_ENV,
        rightpass_qa_env::var_os(DEV_UI_BINARY_ENV),
    )
    .map_err(|error| error.to_string())
}

/// The tester build, hidden and muted, on `target`'s folder. Nothing is typed before the folder is proved. Page text is
/// kept out of errors: a wait that fails while a secret is on screen must not print it.
pub fn launch_dev_app(sc: &Scenario, target: &Disposable) -> Step<AppDriver> {
    let config = qa_config()?;
    let mut spec = OwnerLaunch::new(APP, dev_ui_binary()?, sc.scratch("run"));
    spec.product_dirs = config.installed_product_dirs();
    let spec = spec
        .hidden(true)
        .mute(true)
        .fresh_start(false)
        .ready(Locator::css("#root *"))
        .env(target.env(DATA_ROOT_ENV), Vec::new());
    AppDriver::launch(spec, sc.tracker(), UI)
}
