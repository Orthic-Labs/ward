//! J-004 (P45): a secret never reaches the window (text, every element's attributes and values), the accessibility tree,
//! the clipboard, the app's log, the disposable data folder, the run folder or the engine's stderr, once the app and the
//! engine have stopped. The canaries are made at run time, are never printed, and are never written to a report. Driven
//! through the owner door only; no script and no private command.
//!
//! The journey runs only on a disposable target. The test creates a fresh data folder itself, passes its path to the
//! engine and the app, and `disposable::prove` checks the engine's own report (the tester identity, and a data root
//! inside that folder) before anything is created, typed or written. Until the tester build honours the folder key, the
//! journey stops with `BLOCKED` at that check.
//!
//! The matrix covers the unlock form's typed secret, the vault password and the Emergency Kit Secret Key that
//! `vault.create` answers with. Every on-screen surface (window text, element attributes and values, the accessibility
//! tree, the clipboard) is searched for all three. Crash reports live in the disposable folder's `crashes` folder and are
//! searched with it; no crash is induced. Not covered here (open in the P45 report): export files, agent answers, the
//! `rp` command line, the browser native messaging host, the FFI boundary and the IPC boundary. Each needs its own surface.
//!
//! The owner's pasteboard is read before the journey and put back as text afterwards. Non-text contents are not kept.
//! `read_clipboard` turns a failed read into an empty text, so a probe is written and read back first; without that
//! round trip an empty read could not be told from a failed one, and the clipboard check would pass unproved.
#[path = "support/app.rs"]
mod app;
#[path = "support/canary.rs"]
mod canary;
#[path = "support/disposable.rs"]
mod disposable;
#[path = "support/engine.rs"]
mod engine;
#[path = "support/fresh.rs"]
mod fresh;

use std::path::Path;

use rightkit_qa::harness::Scenario;
use rightpass_qa_e2e::*;

use app::{DevApp, UNLOCK_ERROR, UNLOCK_PASSWORD, UNLOCK_SUBMIT};
use canary::Canary;
use fresh::{locked_vault, open_fresh, Fresh};

/// A fixed text with no secret in it. The pasteboard holds it before the copy chord, so the read must return it.
const CLIPBOARD_PROBE: &str = "rightpass-qa clipboard probe";

/// The text on the macOS pasteboard. Read only; the value is never printed.
#[cfg(target_os = "macos")]
fn clipboard_text() -> Step<String> {
    Ok(rightkit_qa::desktop_mac::read_clipboard())
}

#[cfg(not(target_os = "macos"))]
fn clipboard_text() -> Step<String> {
    Err("BLOCKED: the clipboard check is wired for macOS only; this journey cannot cover Windows yet".to_owned())
}

/// Puts `value` on the macOS pasteboard.
#[cfg(target_os = "macos")]
fn write_clipboard(value: &str) -> Step<()> {
    rightkit_qa::desktop_mac::copy_clipboard(value)
        .map_err(|error| format!("write the clipboard: {error}"))
}

#[cfg(not(target_os = "macos"))]
fn write_clipboard(_value: &str) -> Step<()> {
    Err(
        "BLOCKED: the clipboard is wired for macOS only; this journey cannot cover Windows yet"
            .to_owned(),
    )
}

/// Writes the probe and reads it back. A read that does not return the probe stops the journey before the copy chord.
fn clipboard_round_trip() -> Step<()> {
    write_clipboard(CLIPBOARD_PROBE)?;
    if clipboard_text()? != CLIPBOARD_PROBE {
        return Err(
            "the clipboard probe did not read back, so the clipboard check cannot run".to_owned(),
        );
    }
    Ok(())
}

/// Every text, attribute and element value the window holds, read element by element. An incomplete or truncated read
/// is an error, never a silent pass.
fn window_values(app: &DevApp) -> Step<Vec<String>> {
    let reply = must(
        "read every element in the window",
        app.owner().dom(&Locator::css("*"), true, None),
    )?;
    if reply.matches.len() as u64 != reply.count {
        return Err(format!(
            "the window read is incomplete: {} of {} elements came back",
            reply.matches.len(),
            reply.count
        ));
    }
    let mut values = Vec::with_capacity(reply.matches.len() * 3);
    for found in &reply.matches {
        if found.truncated {
            return Err(
                "an element's text was truncated, so the window was not fully read".to_owned(),
            );
        }
        values.push(found.text.clone());
        values.push(found.attrs.to_string());
        if let Some(value) = &found.state.value {
            values.push(value.to_string());
        }
    }
    Ok(values)
}

/// True when any canary appears in `text`. Only a yes or no leaves this function; no canary value is printed.
fn any_canary_in(canaries: &[&Canary], text: &str) -> bool {
    canaries.iter().any(|found| found.text_in(text))
}

/// Searches one surface for every canary. A missing or empty surface is an error, so nothing passes unsearched.
fn scan_surface(surface: &str, path: &Path, canaries: &[&Canary]) -> Step<()> {
    for found in canaries {
        let scan = must(
            &format!("scan the {surface}"),
            canary::scan_tree(path, found),
        )?;
        if scan.files == 0 {
            return Err(format!(
                "the {surface} holds no files, so nothing was searched"
            ));
        }
        if scan.skipped_links > 0 {
            return Err(format!(
                "the {surface} holds {} symbolic links that were not followed",
                scan.skipped_links
            ));
        }
        if !scan.hits.is_empty() {
            let names: Vec<String> = scan
                .hits
                .iter()
                .map(|hit| hit.display().to_string())
                .collect();
            return Err(format!(
                "a secret is in the {surface}: {}",
                names.join(", ")
            ));
        }
    }
    Ok(())
}

/// The typed-secret journey on a locked vault in `fresh`. `before` is the pasteboard text the copy chord starts from.
fn typed_secret_journey(
    sc: &Scenario,
    fresh: &Fresh,
    password: &Canary,
    kit: &Canary,
    before: &str,
) -> Step<()> {
    let typed = Canary::new("unlock");
    // Every surface is searched for all three: the typed secret, the vault password and the Emergency Kit Secret Key.
    let canaries = [&typed, password, kit];
    let mut app = must("launch the app", DevApp::launch(sc, &fresh.target))?;
    must("the owner door reports health", app.assert_healthy())?;
    must("#root has rendered text", app.wait_root_text())?;
    must(
        "the first-run legal gate, when the folder has none",
        app.accept_legal_gate_if_shown(),
    )?;
    must(
        "the unlock form to appear",
        app.wait_present(UNLOCK_PASSWORD),
    )?;

    must("focus the password field", app.press(UNLOCK_PASSWORD))?;
    must(
        "type the canary into the password field",
        app.owner().type_text(&typed.text, None),
    )?;
    // The copy path: select and copy the typed field, so a leak by copy shows on the pasteboard. A password input may
    // refuse the copy; whether the copy changed the pasteboard is reported below, not assumed.
    must("select the field's text", app.owner().key("cmd+a", None))?;
    must("copy the field's text", app.owner().key("cmd+c", None))?;
    let pasted = clipboard_text()?;
    eprintln!(
        "J-004 copy: the copy chord changed the pasteboard: {}",
        pasted != before
    );
    must("submit the unlock form", app.press(UNLOCK_SUBMIT))?;
    must(
        "the unlock attempt to finish",
        wait_until("the unlock form to answer", UI, || {
            let still_locked = app.count(UNLOCK_PASSWORD)? > 0;
            let refused = app.count(UNLOCK_ERROR)? > 0;
            Ok((!still_locked || refused).then_some(()))
        }),
    )?;

    let page = must(
        "read the page text",
        app.owner().dom(&Locator::css("body"), false, None),
    )?;
    if page
        .matches
        .iter()
        .any(|found| any_canary_in(&canaries, &found.text))
    {
        return Err("a secret is in the window text".to_owned());
    }
    let values = window_values(&app)?;
    if values.iter().any(|value| any_canary_in(&canaries, value)) {
        return Err("a secret is in the window: an element's text, attribute or value".to_owned());
    }

    if any_canary_in(&canaries, &pasted) {
        return Err("a secret is on the clipboard".to_owned());
    }

    let tree = must("read the accessibility tree", app.owner().ax(None, None))?;
    if tree.truncated {
        return Err("the accessibility tree was truncated, so it was not fully read".to_owned());
    }
    let ax_text = format!("{} {}", tree.tree, serde_json::Value::Array(tree.nodes));
    if any_canary_in(&canaries, &ax_text) {
        return Err("a secret is in the accessibility tree".to_owned());
    }

    let log_path = app.log_path();
    let run_dir = app.run_dir();
    must("stop the app", app.stop_checked())?;

    // The disposable folder holds the crash folder and the vault; the spill holds every byte of engine stderr.
    scan_surface("app log", &log_path, &canaries)?;
    scan_surface("disposable data folder", fresh.target.root(), &canaries)?;
    scan_surface("run folder", &run_dir, &canaries)?;
    scan_surface("engine stderr", &fresh.spill, &canaries)?;
    Ok(())
}

/// Opens a fresh disposable vault, locks it and runs the typed-secret journey on it.
fn typed_secret_on_fresh_vault(sc: &Scenario) -> Step<()> {
    let fresh = open_fresh(sc, "canary")?;

    // The vault password and the Emergency Kit Secret Key come from the engine. The typed secret is a wrong unlock.
    let password = Canary::new("vault");
    let kit = locked_vault(sc, &fresh, &password.text)?;
    if kit.trim().is_empty() {
        return Err(
            "vault.create answered an empty Secret Key, so it cannot be searched for".to_owned(),
        );
    }
    let kit_canary = Canary::from_text(&kit);
    drop(kit);

    typed_secret_journey(sc, &fresh, &password, &kit_canary, CLIPBOARD_PROBE)
}

fn canary_scenario(sc: &Scenario) -> Step<()> {
    // The owner's text is read before anything writes the pasteboard, and is put back whatever the outcome.
    let prior = clipboard_text()?;
    let outcome = clipboard_round_trip().and_then(|()| typed_secret_on_fresh_vault(sc));
    let restored = write_clipboard(&prior);
    outcome.and(restored)
}

#[test]
fn a_typed_secret_never_reaches_the_window_the_accessibility_tree_the_clipboard_the_log_or_the_data(
) {
    harness()
        .expect("the QA harness")
        .scenario("journey J-004", "fast", &[PLATFORM], |sc: &Scenario| {
            check(canary_scenario(sc))
        })
        .require_ran();
}
