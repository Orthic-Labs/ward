//! The app's window, as the vault screen driver reads it: each control by its test id, each sidebar button by its nav id,
//! and the words the import screen shows.
use std::time::Duration;

use rightkit_qa::vault_screen::VaultScreen;

use super::app::{UNLOCK_PASSWORD, UNLOCK_SUBMIT};

/// The sidebar buttons carry the destination's id in `data-nav-id`.
pub const NAV_ALL: &str = "button[data-nav-id=\"all\"]";
/// The item count of the main view, as the window words it.
pub const ITEM_COUNT: &str = "[data-testid=\"item-count\"]";

pub const VAULT: VaultScreen<'static> = VaultScreen {
    unlock_password: UNLOCK_PASSWORD,
    unlock_confirm: "[data-testid=\"unlock-confirm\"]",
    unlock_submit: UNLOCK_SUBMIT,
    recovery_key: "[data-testid=\"secret-key\"]",
    recovery_done: "[data-testid=\"kit-done\"]",
    lock: "[data-testid=\"lock\"]",
    new_item: "[data-testid=\"new-item\"]",
    item_form: "[data-testid=\"item-form\"]",
    item_template: "[data-testid=\"item-template\"]",
    item_title: "[data-testid=\"item-title\"]",
    item_username: "[data-testid=\"item-username\"]",
    item_origins: "[data-testid=\"item-origins\"]",
    item_password: "[data-testid=\"secret-input-password\"]",
    item_save: "[data-testid=\"item-save\"]",
    import_nav: "button[data-nav-id=\"migration\"]",
    import_view: "[data-testid=\"migration-view\"]",
    import_format: "[data-testid=\"import-format\"]",
    import_format_label: "Chrome (CSV)",
    import_path: "[data-testid=\"import-path\"]",
    import_collection: "[data-testid=\"import-collection\"]",
    import_collection_label: "Personal",
    import_preview: "[data-testid=\"import-preview\"]",
    import_commit: "[data-testid=\"import-commit\"]",
    import_plan: "[data-testid=\"import-plan\"]",
    import_plan_message: "[data-testid=\"import-plan\"] [data-testid=\"import-message\"]",
    import_done: "[data-testid=\"import-done\"]",
    import_done_message: "[data-testid=\"import-done\"] [data-testid=\"import-message\"]",
    ready_notice: "{count} items ready",
    imported_notice: "Imported {count} items",
    // The synthetic set is ten thousand rows.
    import_timeout: Duration::from_secs(15 * 60),
};
