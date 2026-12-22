//! The names installed copies already use. A change here orphans vaults and stored keys.
use rightpass_protocol::{
    browser_service, credential_namespace, credential_namespace_of, identity, passkey_service,
    run_as, vault_service, BUNDLE_ID, INSTALLED, PASSKEY_METHODS, PASSKEY_METHOD_STATUS,
};

#[test]
fn the_installed_names_are_frozen() {
    assert_eq!(identity(), &INSTALLED);
    assert_eq!(vault_service(), "rightpass-vault");
    assert_eq!(passkey_service(), "rightpass-passkey");
    assert_eq!(browser_service(), "rightpass-browser");
    assert_eq!(BUNDLE_ID, "com.orthiclabs.rightpass");
    assert_eq!(credential_namespace(), "com.orthiclabs.rightpass");
    assert_eq!(
        credential_namespace_of("vault"),
        "com.orthiclabs.rightpass.vault"
    );
    assert!(run_as(INSTALLED).is_err());
}

#[test]
fn the_vault_is_where_the_other_platforms_keep_it() {
    for layout in [
        rightpass_apple_ffi::layout::layout(),
        rightpass_android_ffi::layout::layout(),
    ] {
        assert_eq!(layout.vault_dir, "vault");
        assert_eq!(layout.vault_file, "vault.rkpv");
        assert!(layout.validate().is_ok());
    }
}

#[test]
fn the_broker_admits_a_signer_on_each_desktop_platform() {
    assert_eq!(rightpass_engine::owner::policy().signers().len(), 2);
}

#[test]
fn the_passkey_endpoint_serves_its_four_methods_only() {
    assert_eq!(PASSKEY_METHODS.len(), 4);
    assert!(PASSKEY_METHODS
        .iter()
        .all(|method| method.starts_with("vault.passkey.")));
    assert!(PASSKEY_METHODS.contains(&PASSKEY_METHOD_STATUS));
}
