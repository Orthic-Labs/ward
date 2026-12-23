//! `browser.*`: registers the native messaging host installed beside this engine with the user's browsers, so the
//! extension can start it. The commands, the rules and the places are `rightkit_vault_native_host`; this file says
//! only where RightPass keeps its files, which copy may change the browsers' host and what a refusal says.
use std::path::Path;

use rightkit_vault_native_host::commands::BrowserCommands;

/// Where the manifests go on Windows, under the app data root. The registry names them there.
const WINDOWS_MANIFESTS: &str = "browser-hosts";

/// `window`: the window asked, so a change is allowed. The one-shot command line only reports.
pub fn commands(data: &Path, window: bool) -> BrowserCommands {
    BrowserCommands::new(
        rightpass_protocol::BROWSER_HOST_NAME,
        data.join(WINDOWS_MANIFESTS),
        // Browsers know one host by this name. A tester copy that took it over would redirect the owner's extension.
        rightpass_protocol::identity() == &rightpass_protocol::INSTALLED,
        "only the installed app may change which program the browsers use",
    )
    .serve_changes(window)
}
