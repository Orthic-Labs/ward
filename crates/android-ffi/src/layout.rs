#![forbid(unsafe_code)]

//! This app's names for its vault: the directory and file under the app's files folder, and the field names its items
//! use. Names only. The logic is `rightkit_vault_provider`. The names match the Apple app and the desktop engine, so one
//! vault file opens on each.

use rightkit_vault_provider::Layout;

/// The layout of RightPass's vault file.
pub fn layout() -> Layout {
    Layout {
        vault_dir: "vault".to_string(),
        vault_file: "vault.rkpv".to_string(),
        passkey_record_field: "passkey_record".to_string(),
        passkey_rp_id_field: "rp_id".to_string(),
        passkey_credential_id_field: "credential_id".to_string(),
        login_password_field: "password".to_string(),
        app_bindings_field: "app_bindings".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_vault_is_where_the_other_platforms_keep_it() {
        let layout = layout();
        assert_eq!(layout.vault_dir, "vault");
        assert_eq!(layout.vault_file, "vault.rkpv");
        assert!(layout.validate().is_ok());
    }
}
