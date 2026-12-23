//! The foundation owners the window host registers once, under one caller policy
//! (`rightkit_tauri_shell::host`, features `host-services` and `license`):
//!
//! * M10 settings: one `rightkit_app_settings` document under the data root, behind the
//!   `rightkit_settings_*` commands that `@rightkit/settings-ui/shell-adapter` and `@rightkit/onboarding` call.
//! * M14 legal acceptance: the native legal receipt (`rightkit_legal_receipt_*`). The renderer declares what the
//!   gate showed; the service compares it with the manifest compiled in here (`legal/legal-manifest.json`),
//!   stamps the time itself and stores the receipt.
//! * M12/M13 licence: `rightkit_license::LicenseClient` behind the `rightkit_license_*` commands
//!   (`@rightkit/license`). Until the app registers its appKey, licence host and public key ([`LICENSE`]), the client
//!   is `LicenseSetup::Disabled`: `status` answers `mode: disabled`, nothing touches the network, and the app runs.
//! * M17 HTTP: [`AppHttp`], the one `rightkit_http` client for the app's own calls, pinned to the registered licence
//!   host (first-party: that host only, HTTPS only). There is none while licensing is disabled.
//!
//! Every service trusts the `main` window only. The renderer never names a path, a namespace or a key.

use std::path::Path;

use rightkit_app_settings::Document;
use rightkit_credentials::Store;
use rightkit_license::LicenseClient;
pub use rightkit_tauri_shell::host::LicenseRegistration;
use rightkit_tauri_shell::host::{
    registered_http_client, registered_license_client, DocumentReceiptStore, HostServices,
    LegalManifest, LegalReceiptService, ServiceTrust, SettingsBridge, SettingsHostService,
    StaticSchema,
};

/// The only window the template has (`tauri.conf.json`); every host service trusts it and nothing else.
pub const TRUSTED_WINDOWS: [&str; 1] = ["main"];

/// The settings document's namespace and schema version. Bump the version with a migration in the renderer.
pub const SETTINGS_NAMESPACE: &str = "rightpass";
pub const SETTINGS_VERSION: u32 = 1;
/// Top-level settings keys the renderer may write. `onboarding.state` is `@rightkit/onboarding`'s progress and its
/// mirror of the legal acceptance. Add each key the app's own settings write.
pub const SETTINGS_KEYS: [&str; 1] = ["onboarding.state"];

/// The legal receipt lives in its own document, beside the settings, so a settings reset never clears it.
const LEGAL_NAMESPACE: &str = "rightpass-legal";

/// The device identity's account in the app's credential store.
const DEVICE_ACCOUNT: &str = "device-id";

/// `None` until the app is registered: licensing is then disabled (no network, `mode: disabled`) and the app runs.
pub const LICENSE: Option<LicenseRegistration> = None;

/// The manifest `legal-snapshot` writes, compiled in. The renderer imports the same file.
const LEGAL_MANIFEST_JSON: &str = include_str!("../../legal/legal-manifest.json");

/// The manifest the receipt service compares a declaration with, read by RightKit. The release
/// check compares it with the generated contract's acceptance version and material digest.
pub fn legal_manifest() -> Result<LegalManifest, String> {
    LegalManifest::from_browser_manifest_json(LEGAL_MANIFEST_JSON).map_err(|e| e.to_string())
}

/// The settings bridge over `<data root>/settings.json`.
pub fn settings_service(data_root: &Path) -> Result<SettingsHostService, String> {
    let document = Document::open_path(data_root.join("settings.json"), SETTINGS_NAMESPACE)
        .map_err(|e| e.to_string())?;
    let schema = StaticSchema::new(SETTINGS_VERSION).keys(SETTINGS_KEYS);
    Ok(SettingsHostService::new(SettingsBridge::new(
        document, schema,
    )))
}

/// The legal receipt over `<data root>/legal-receipt.json`.
pub fn legal_service(data_root: &Path) -> Result<LegalReceiptService, String> {
    let document = Document::open_path(data_root.join("legal-receipt.json"), LEGAL_NAMESPACE)
        .map_err(|e| e.to_string())?;
    Ok(LegalReceiptService::new(
        legal_manifest()?,
        DocumentReceiptStore::new(document),
    ))
}

/// The licence client over the app's credential store: disabled until [`LICENSE`] is registered.
pub fn license_client(store: Store, data_root: &Path) -> Result<LicenseClient, String> {
    registered_license_client(
        LICENSE.as_ref(),
        env!("CARGO_PKG_VERSION"),
        store,
        DEVICE_ACCOUNT,
        data_root,
    )
}

/// The app's HTTP client (M17): first-party to the licence host, HTTPS only, with the shared timeouts, bounded
/// bodies and retry policy of `rightkit_http`. Add a host here only for a service the app really calls.
pub struct AppHttp(pub rightkit_http::Client);

pub fn app_http(registration: Option<&LicenseRegistration>) -> Option<AppHttp> {
    registered_http_client(registration, "RightPass", env!("CARGO_PKG_VERSION")).map(AppHttp)
}

/// Every host service, under one caller policy that trusts [`TRUSTED_WINDOWS`]. Logs are listed too: once host
/// services are installed, the renderer log commands ask this policy.
pub fn host_services(data_root: &Path, license: LicenseClient) -> Result<HostServices, String> {
    let trust = || ServiceTrust::for_labels(TRUSTED_WINDOWS);
    HostServices::builder()
        .settings(settings_service(data_root)?, trust())
        .legal(trust(), legal_service(data_root)?)
        .license_client(trust(), license)
        .logs(trust())
        // The `rk_shell_*` commands, the engine call among them, answer the trusted windows only.
        .guard_shell_commands(trust())
        .build()
        .map_err(|e| e.to_string())
}
