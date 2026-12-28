//! The names installed copies already use. A change here orphans vaults and stored keys.
use ward_protocol::{
    browser_service, credential_namespace, credential_namespace_of, identity, passkey_service,
    run_as, vault_service, BUNDLE_ID, INSTALLED,
};

#[test]
fn the_installed_names_are_frozen() {
    assert_eq!(identity(), &INSTALLED);
    assert_eq!(vault_service(), "ward-vault");
    assert_eq!(passkey_service(), "ward-passkey");
    assert_eq!(browser_service(), "ward-browser");
    assert_eq!(BUNDLE_ID, "com.orthiclabs.ward");
    assert_eq!(credential_namespace(), "com.orthiclabs.ward");
    assert_eq!(
        credential_namespace_of("vault"),
        "com.orthiclabs.ward.vault"
    );
    assert!(run_as(INSTALLED).is_err());
}

#[test]
fn the_vault_is_where_the_other_platforms_keep_it() {
    let layout = rightkit_vault_provider::Layout::standard();
    assert_eq!(layout.vault_dir, "vault");
    assert_eq!(layout.vault_file, "vault.rkpv");
    assert_eq!(layout.passkey_record_field, "passkey_record");
    assert_eq!(layout.passkey_rp_id_field, "rp_id");
    assert_eq!(layout.passkey_credential_id_field, "credential_id");
    assert_eq!(layout.login_password_field, "password");
    assert_eq!(layout.app_bindings_field, "app_bindings");
    assert!(layout.validate().is_ok());
}

#[test]
fn the_broker_admits_a_signer_on_each_desktop_platform() {
    assert_eq!(ward_engine::owner::policy().signers().len(), 2);
}
