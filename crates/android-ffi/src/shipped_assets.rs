//! The files the app ships that Rust reads at run time, checked as Rust will read them.
#![forbid(unsafe_code)]

use rightkit_vault_provider::assetlinks::{is_listed, observed_app, privileged_browsers};

/// The privileged-browser allowlist: Google's published list, as the app packages it.
const ALLOWLIST: &str =
    include_str!("../../../android/app/src/main/assets/privileged_browsers.json");

type TestResult = Result<(), Box<dyn std::error::Error>>;

fn text_at<'a>(value: &'a serde_json::Value, pointer: &str) -> Option<&'a str> {
    value.pointer(pointer).and_then(|v| v.as_str())
}

/// The release certificates a browser is shipped under, as the list writes them.
fn release_certificates(package: &str) -> Result<Vec<String>, Box<dyn std::error::Error>> {
    let list: serde_json::Value = serde_json::from_str(ALLOWLIST)?;
    let apps = list
        .get("apps")
        .and_then(|a| a.as_array())
        .ok_or("no apps")?;
    Ok(apps
        .iter()
        .filter(|app| text_at(app, "/info/package_name") == Some(package))
        .flat_map(|app| {
            app.pointer("/info/signatures")
                .and_then(|s| s.as_array())
                .into_iter()
                .flatten()
        })
        .filter(|signature| text_at(signature, "/build") == Some("release"))
        .filter_map(|signature| text_at(signature, "/cert_fingerprint_sha256"))
        .map(|hex| hex.replace(':', "").to_ascii_lowercase())
        .collect())
}

#[test]
fn the_browsers_people_use_are_trusted_by_their_release_certificate() -> TestResult {
    let listed = privileged_browsers(ALLOWLIST).map_err(|f| f.detail)?;
    for package in ["com.android.chrome", "com.sec.android.app.sbrowser"] {
        let certificates = release_certificates(package)?;
        assert!(!certificates.is_empty(), "{package} is not listed");
        for certificate in certificates {
            let app = observed_app(package, &certificate).map_err(|r| r.as_str())?;
            assert!(is_listed(&listed, &app), "{package} is not trusted");
        }
    }
    let stranger = observed_app("com.android.chrome", &"0123456789abcdef".repeat(4))
        .map_err(|r| r.as_str())?;
    assert!(!is_listed(&listed, &stranger));
    Ok(())
}
