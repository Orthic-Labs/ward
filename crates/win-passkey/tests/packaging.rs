//! The files that package the provider agree with each other and with the code. Windows reports a mismatch only as a
//! missing identity or a class that never starts, so it is checked here.

use ward_win_passkey::CLSID_TEXT;

const PACKAGE: &str = include_str!("../../../packaging/windows/AppxManifest.xml");
const PROGRAM: &str = include_str!("../../../packaging/windows/ward-passkey-provider.exe.manifest");
const HOOKS: &str = include_str!("../../../packaging/windows/passkey-hooks.nsh");

/// The value of `name` on the first `<element` of the file. Comments before the root element are skipped.
fn attribute<'a>(xml: &'a str, element: &str, name: &str) -> Option<&'a str> {
    let body = xml.split_once("-->").map_or(xml, |(_, body)| body);
    let mut rest = body;
    let tag = loop {
        let (_, after) = rest.split_once(&format!("<{element}"))?;
        rest = after;
        if after.starts_with(char::is_whitespace) {
            break after.split_once('>')?.0;
        }
    };
    let mut words = tag.split("=\"");
    let mut key = words.next()?;
    for word in words {
        let (value, next) = word.split_once('"')?;
        if key.trim() == name {
            return Some(value);
        }
        key = next;
    }
    None
}

// rk-test: contract
#[test]
fn the_program_and_the_identity_package_name_one_identity() {
    let identity = |name| attribute(PACKAGE, "Identity", name);
    let program = |name| attribute(PROGRAM, "msix", name);
    assert_eq!(identity("Name"), Some("OrthicLabs.Ward"));
    assert_eq!(identity("Name"), program("packageName"));
    assert!(identity("Publisher").is_some());
    assert_eq!(identity("Publisher"), program("publisher"));
    let application = attribute(PACKAGE, "Application", "Id");
    assert!(application.is_some());
    assert_eq!(application, program("applicationId"));
    assert!(HOOKS.contains("\"OrthicLabs.Ward\""));
}

// rk-test: contract
#[test]
fn the_package_starts_the_class_the_code_registers() {
    assert_eq!(attribute(PACKAGE, "com:Class", "Id"), Some(CLSID_TEXT));
    assert_eq!(
        attribute(PACKAGE, "com:ExeServer", "Arguments"),
        Some("-PluginActivated")
    );
}

// rk-test: contract
#[test]
fn the_package_puts_no_command_on_the_path() {
    assert!(!PACKAGE.contains("Category=\"windows.appExecutionAlias\""));
}
