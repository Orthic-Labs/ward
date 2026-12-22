//! The tester copy's identity: its own data folder, credential store namespaces and local services, so a test session
//! only ever holds a synthetic vault and cannot reach the owner's.

use rightkit_roots::mode::AppId;
use rightpass_protocol::{run_as, Identity};

/// The first argument that makes the tester executable run as its own engine.
pub const ENGINE_ARG: &str = "--engine";

const DEV: Identity = Identity {
    app: AppId::new("rightpass")
        .with_dev_dir("rightpass-dev")
        .dev_variant(),
    name: "rightpass-dev",
    engine: "rightpass-dev",
    engine_args: &[ENGINE_ARG],
};

/// Takes the tester identity, or ends the process: running on as the installed app would open the owner's vault.
pub fn become_dev() {
    if let Err(error) = run_as(DEV) {
        eprintln!("rightpass-dev: {error}");
        std::process::exit(3);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rightpass_protocol::{app_data_root, credential_namespace_of, vault_service, INSTALLED};

    #[test]
    fn the_tester_copy_shares_no_name_with_the_installed_app() {
        become_dev();
        assert_ne!(DEV.app.dir_name(), INSTALLED.app.dir_name());
        assert_eq!(vault_service(), "rightpass-dev-vault");
        assert_eq!(
            credential_namespace_of("vault"),
            "com.orthiclabs.rightpass-dev.vault"
        );
        let root = app_data_root().map(|dir| dir.display().to_string());
        assert!(root.is_ok_and(|dir| dir.contains("rightpass-dev")));
    }
}
