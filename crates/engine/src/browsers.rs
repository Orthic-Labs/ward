//! `browser.*`: registers the native messaging host installed beside this engine with the user's browsers, so the
//! extension can start it. The commands, the rules and the places are `rightkit_vault_native_host`; this file says
//! only where Ward keeps its files, which copy may change the browsers' host and what a refusal says.
use std::path::Path;

use rightkit_vault_native_host::commands::BrowserCommands;
use ward_protocol::{identity, BROWSER_HOST_ID, BROWSER_HOST_NAME, INSTALLED};

/// Where the manifests go on Windows, under the app data root. The registry names them there.
const WINDOWS_MANIFESTS: &str = "browser-hosts";

/// `window`: the window asked, so a change is allowed. The one-shot command line only reports.
pub fn commands(data: &Path, window: bool) -> BrowserCommands {
    BrowserCommands::for_copy(
        BROWSER_HOST_ID,
        BROWSER_HOST_NAME,
        data.join(WINDOWS_MANIFESTS),
        identity(),
        &INSTALLED,
        "only the installed app may change which program the browsers use",
    )
    .serve_changes(window)
}

#[cfg(test)]
mod tests {
    use super::*;
    use ward_protocol::Identity;

    // The rule is RightKit's `for_copy`; this pins what it rests on here: a tester identity is not the installed one.
    #[test]
    fn a_tester_copy_is_not_the_installed_copy() {
        for other in [
            Identity {
                app: INSTALLED.app.with_dev_dir("ward-dev"),
                ..INSTALLED
            },
            Identity {
                name: "ward-dev",
                ..INSTALLED
            },
        ] {
            assert_ne!(other, INSTALLED);
        }
    }
}
