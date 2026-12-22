//! The steps a person takes in the app's window: create the vault, save a login, lock, and import a file. Each step
//! presses or types into a control found by its test id, or a sidebar button found by its nav id, through the owner
//! door. The app makes every change itself; the journeys send it nothing else.
use std::path::Path;
use std::time::{Duration, Instant};

use crate::{must, wait_until, Locator, Step, WaitSpec, UI};
use rightkit_qa::owner::{WaitState, WaitTarget};

use super::app::{DevApp, UNLOCK_PASSWORD, UNLOCK_SUBMIT};

/// The longest a preview or an import may take on the window. The synthetic set is ten thousand rows.
pub const IMPORT_TIMEOUT: Duration = Duration::from_secs(15 * 60);

const CREATE_CONFIRM: &str = "[data-testid=\"unlock-confirm\"]";
const KIT_SECRET_KEY: &str = "[data-testid=\"secret-key\"]";
const KIT_DONE: &str = "[data-testid=\"kit-done\"]";
const LOCK: &str = "[data-testid=\"lock\"]";
const NEW_ITEM: &str = "[data-testid=\"new-item\"]";
const ITEM_FORM: &str = "[data-testid=\"item-form\"]";
const ITEM_TEMPLATE: &str = "[data-testid=\"item-template\"]";
const ITEM_TITLE: &str = "[data-testid=\"item-title\"]";
const ITEM_USERNAME: &str = "[data-testid=\"item-username\"]";
const ITEM_ORIGINS: &str = "[data-testid=\"item-origins\"]";
const ITEM_PASSWORD: &str = "[data-testid=\"secret-input-password\"]";
const ITEM_SAVE: &str = "[data-testid=\"item-save\"]";
/// The sidebar buttons carry the destination's id in `data-nav-id`.
pub const NAV_ALL: &str = "button[data-nav-id=\"all\"]";
const NAV_MIGRATION: &str = "button[data-nav-id=\"migration\"]";
const MIGRATION_VIEW: &str = "[data-testid=\"migration-view\"]";
const IMPORT_FORMAT: &str = "[data-testid=\"import-format\"]";
const IMPORT_PATH: &str = "[data-testid=\"import-path\"]";
const IMPORT_COLLECTION: &str = "[data-testid=\"import-collection\"]";
const IMPORT_PREVIEW: &str = "[data-testid=\"import-preview\"]";
const IMPORT_COMMIT: &str = "[data-testid=\"import-commit\"]";
const IMPORT_PLAN: &str = "[data-testid=\"import-plan\"]";
const IMPORT_PLAN_MESSAGE: &str = "[data-testid=\"import-plan\"] [data-testid=\"import-message\"]";
const IMPORT_DONE: &str = "[data-testid=\"import-done\"]";
const IMPORT_DONE_MESSAGE: &str = "[data-testid=\"import-done\"] [data-testid=\"import-message\"]";
/// The item count of the main view, as the window words it.
pub const ITEM_COUNT: &str = "[data-testid=\"item-count\"]";

/// Types `text` into the control at `css`, after a click gives it focus.
fn type_into(app: &DevApp, css: &str, text: &str) -> Step<()> {
    app.press(css)?;
    must(
        &format!("type into {css}"),
        app.owner().type_text(text, None),
    )
}

/// Creates the vault in the window under `password`, passes the Emergency Kit step by its Done button and returns the
/// Secret Key the window showed. The caller decides what to do with it; this function prints nothing.
pub fn create_vault(app: &DevApp, password: &str) -> Step<String> {
    app.wait_present(UNLOCK_PASSWORD)?;
    type_into(app, UNLOCK_PASSWORD, password)?;
    type_into(app, CREATE_CONFIRM, password)?;
    app.press(UNLOCK_SUBMIT)?;
    app.wait_ui(WaitSpec::text_non_empty(Locator::css(KIT_SECRET_KEY)))?;
    let key = app.text_of(KIT_SECRET_KEY)?;
    app.press(KIT_DONE)?;
    app.wait_present(NEW_ITEM)?;
    Ok(key)
}

/// Locks the vault from the title bar and waits for the unlock form.
pub fn lock(app: &DevApp) -> Step<()> {
    app.press(LOCK)?;
    app.wait_present(UNLOCK_PASSWORD)
}

/// Saves one login from the item form: a title, a user name, one origin and the password. Waits until the save button
/// is enabled, then until the form closes.
pub fn save_login(
    app: &DevApp,
    title: &str,
    username: &str,
    origin: &str,
    password: &str,
) -> Step<()> {
    app.press(NEW_ITEM)?;
    app.wait_present(ITEM_TEMPLATE)?;
    type_into(app, ITEM_TITLE, title)?;
    type_into(app, ITEM_USERNAME, username)?;
    type_into(app, ITEM_ORIGINS, origin)?;
    app.wait_present(ITEM_PASSWORD)?;
    type_into(app, ITEM_PASSWORD, password)?;
    app.wait_ui(WaitSpec::new(
        WaitTarget::One(Locator::css(ITEM_SAVE)),
        WaitState::Enabled,
    ))?;
    app.press(ITEM_SAVE)?;
    wait_until("the item form to close", UI, || {
        Ok((app.count(ITEM_FORM)? == 0).then_some(()))
    })
}

/// Opens a sidebar destination and waits for its screen.
pub fn go_to(app: &DevApp, nav: &str, screen: &str) -> Step<()> {
    app.press(nav)?;
    app.wait_present(screen)
}

/// Chooses `label` in the native select at `css`: the select takes focus from a click and the label is typed, so the
/// browser selects the matching option. The option the select then holds is read back and must be `label`.
fn choose_option(app: &DevApp, css: &str, label: &str) -> Step<()> {
    type_into(app, css, label)?;
    let held = app.text_of(&format!("{css} option:checked"))?;
    if held.trim() != label {
        return Err(format!("{css} holds `{}`, not `{label}`", held.trim()));
    }
    Ok(())
}

/// Imports the CSV at `path` as Chrome (CSV) into the Personal destination, through the Import and export screen:
/// types the path, previews, checks that the preview counts `expected` items, imports, and checks that the report says
/// `expected` items were imported. Returns the milliseconds from the preview click to the done notice.
pub fn import_csv(app: &DevApp, path: &Path, expected: usize) -> Step<u128> {
    go_to(app, NAV_MIGRATION, MIGRATION_VIEW)?;
    choose_option(app, IMPORT_FORMAT, "Chrome (CSV)")?;
    choose_option(app, IMPORT_COLLECTION, "Personal")?;
    let file = path
        .to_str()
        .ok_or_else(|| "the import path is not valid text".to_owned())?;
    type_into(app, IMPORT_PATH, file)?;

    let started = Instant::now();
    app.press(IMPORT_PREVIEW)?;
    wait_until("the import preview", IMPORT_TIMEOUT, || {
        Ok((app.count(IMPORT_PLAN)? > 0).then_some(()))
    })?;
    let plan = app.text_of(IMPORT_PLAN_MESSAGE)?;
    if !plan.contains(&format!("{expected} items ready")) {
        return Err(format!(
            "the preview did not count {expected} items to import"
        ));
    }

    app.press(IMPORT_COMMIT)?;
    wait_until("the import to finish", IMPORT_TIMEOUT, || {
        Ok((app.count(IMPORT_DONE)? > 0).then_some(()))
    })?;
    let elapsed = started.elapsed().as_millis();
    let done = app.text_of(IMPORT_DONE_MESSAGE)?;
    if !done.contains(&format!("Imported {expected} items")) {
        return Err(format!(
            "the import did not report {expected} items imported"
        ));
    }
    Ok(elapsed)
}
