//! `browser.*`: registers the native messaging host installed beside this engine with the user's browsers, so the
//! extension can start it. The commands, the rules and the places are `rightkit_vault_native_host`; this file says
//! only where RightPass keeps its files, which copy may change the browsers' host and what a refusal says.
use std::path::Path;

use rightkit_vault_native_host::commands::BrowserCommands;
use rightpass_protocol::{identity, Identity, BROWSER_HOST_NAME, INSTALLED};

/// Where the manifests go on Windows, under the app data root. The registry names them there.
const WINDOWS_MANIFESTS: &str = "browser-hosts";

/// Browsers know one host by its name. A tester copy that took it over would redirect the owner's extension.
fn owns_host(copy: &Identity) -> bool {
    copy == &INSTALLED
}

/// `window`: the window asked, so a change is allowed. The one-shot command line only reports.
pub fn commands(data: &Path, window: bool) -> BrowserCommands {
    BrowserCommands::new(
        BROWSER_HOST_NAME,
        data.join(WINDOWS_MANIFESTS),
        owns_host(identity()),
        "only the installed app may change which program the browsers use",
    )
    .serve_changes(window)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_installed_copy_owns_the_browsers_host() {
        assert!(owns_host(&INSTALLED));
        for other in [
            Identity {
                app: INSTALLED.app.with_dev_dir("rightpass-dev"),
                ..INSTALLED
            },
            Identity {
                name: "rightpass-dev",
                ..INSTALLED
            },
        ] {
            assert!(!owns_host(&other));
        }
    }
}
