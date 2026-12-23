//! The tester copy must never reach the owner's vault.

/// The tester's own identity source, without the window it runs beside.
#[path = "../../../../crates/dev/src/lib.rs"]
mod tester;

use rightpass_protocol::{
    app_data_root, credential_namespace_of, identity, vault_service, INSTALLED,
};

#[test]
fn the_tester_copy_shares_no_name_with_the_installed_app() {
    tester::become_dev();
    assert_ne!(identity().app.dir_name(), INSTALLED.app.dir_name());
    // The window's single-instance lock: sharing it would make the installed app hand over to an open tester and quit.
    assert_ne!(identity().name, INSTALLED.name);
    assert_eq!(vault_service(), "rightpass-dev-vault");
    assert_eq!(
        credential_namespace_of("vault"),
        "com.orthiclabs.rightpass-dev.vault"
    );
    let root = app_data_root().map(|dir| dir.display().to_string());
    assert!(root.is_ok_and(|dir| dir.contains("rightpass-dev")));
}

#[test]
fn the_tester_engine_argument_is_not_the_restore_one() {
    assert_ne!(tester::ENGINE_ARG, "--qa-restore");
}
