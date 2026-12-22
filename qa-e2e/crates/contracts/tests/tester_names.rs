//! The tester copy must never reach the owner's vault.
use rightpass_dev::become_dev;
use rightpass_protocol::{
    app_data_root, credential_namespace_of, identity, vault_service, INSTALLED,
};

#[test]
fn the_tester_copy_shares_no_name_with_the_installed_app() {
    become_dev();
    assert_ne!(identity().app.dir_name(), INSTALLED.app.dir_name());
    assert_eq!(vault_service(), "rightpass-dev-vault");
    assert_eq!(
        credential_namespace_of("vault"),
        "com.orthiclabs.rightpass-dev.vault"
    );
    let root = app_data_root().map(|dir| dir.display().to_string());
    assert!(root.is_ok_and(|dir| dir.contains("rightpass-dev")));
}
