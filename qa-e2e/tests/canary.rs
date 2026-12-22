//! J-004 (P45): a secret never reaches the window (text, every element's attributes and values), the accessibility tree,
//! the clipboard, the app's log, the disposable data folder or the run folder, once the app has stopped. The canaries
//! are made at run time, are never printed, and are never written to a report. Driven through the owner door only, in
//! the app's window: the vault is created there, the login is saved there, and the vault is locked there.
//!
//! The journey runs only on a disposable target. The test creates a fresh data folder itself and passes its path to the
//! app through one environment key. `disposable::prove` checks the engine's own report (the tester identity, and a data
//! root inside that folder) before anything is typed or written. Until the tester build honours the folder key, the
//! journey stops with `BLOCKED` at that check.
//!
//! The canaries are: the typed secret of a wrong unlock, the vault password typed into the create form, the Emergency
//! Kit Secret Key the window shows, and the password of the login saved in the window. Every on-window surface (window
//! text, element attributes and values, the accessibility tree) is searched for all four, and so is the clipboard after
//! the copy chord. The login's user name is not a canary: the window shows it by design. The app log, the disposable
//! folder (the vault file, the app's logs and its crash folder) and the run folder are searched for all four once the
//! app has stopped. The app's stdout and stderr go to its log in the run folder, which is searched. The engine is started
//! by the app, so the engine's stderr is searched only if the app's supervisor sends it to that log; this journey has no
//! separate capture of it, and that is not verified here. Not covered here (open in the P45 report): export files, agent answers, the
//! `rp` command line, the browser native messaging host, the FFI boundary and the IPC boundary. Each needs its own surface.
//!
//! The owner's pasteboard is read before the journey and put back as text afterwards. Non-text contents are not kept.
//! `read_clipboard` turns a failed read into an empty text, so a probe is written and read back first; without that
//! round trip an empty read could not be told from a failed one, and the clipboard check would pass unproved.

use std::path::Path;

use rightkit_qa::harness::Scenario;
use rightpass_qa_e2e::*;

use rightpass_qa_e2e::support::app::{DevApp, UNLOCK_ERROR, UNLOCK_PASSWORD, UNLOCK_SUBMIT};
use rightpass_qa_e2e::support::canary::{self, Canary};
use rightpass_qa_e2e::support::fresh::{open_fresh, Fresh};
use rightpass_qa_e2e::support::window;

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

/// The window, read three ways (page text, every element's text, attributes and values, and the accessibility tree),
/// searched for every canary.
fn window_clean(app: &DevApp, canaries: &[&Canary]) -> Step<()> {
    let page = must(
        "read the page text",
        app.owner().dom(&Locator::css("body"), false, None),
    )?;
    if page
        .matches
        .iter()
        .any(|found| any_canary_in(canaries, &found.text))
    {
        return Err("a secret is in the window text".to_owned());
    }
    let values = window_values(app)?;
    if values.iter().any(|value| any_canary_in(canaries, value)) {
        return Err("a secret is in the window: an element's text, attribute or value".to_owned());
    }

    let tree = must("read the accessibility tree", app.owner().ax(None, None))?;
    if tree.truncated {
        return Err("the accessibility tree was truncated, so it was not fully read".to_owned());
    }
    let ax_text = format!("{} {}", tree.tree, serde_json::Value::Array(tree.nodes));
    if any_canary_in(canaries, &ax_text) {
        return Err("a secret is in the accessibility tree".to_owned());
    }
    Ok(())
}

/// On the locked window: a wrong unlock typed into the form, the copy chord on that field, the submit, and then the
/// window and the clipboard searched for every canary. `before` is the pasteboard text the copy chord starts from.
fn typed_secret_at_unlock(
    app: &DevApp,
    typed: &Canary,
    canaries: &[&Canary],
    before: &str,
) -> Step<()> {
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

    window_clean(app, canaries)?;
    if any_canary_in(canaries, &pasted) {
        return Err("a secret is on the clipboard".to_owned());
    }
    Ok(())
}

/// Creates the vault in the window, saves the login that holds the canary values, locks the vault, runs the typed-secret
/// steps, stops the app and searches the surfaces that outlive it.
fn canary_journey(sc: &Scenario, fresh: &Fresh, before: &str) -> Step<()> {
    let mut app = must("launch the app", DevApp::launch(sc, &fresh.target))?;
    must("the owner door reports health", app.assert_healthy())?;
    must("#root has rendered text", app.wait_root_text())?;
    must(
        "the first-run legal gate, when the folder has none",
        app.accept_legal_gate_if_shown(),
    )?;

    // The vault password is typed into the create form; the Emergency Kit Secret Key is read from the window's kit step.
    let password = Canary::new("vault");
    let kit = must(
        "create the vault in the window",
        window::create_vault(&app, &password.text),
    )?;
    if kit.trim().is_empty() {
        return Err(
            "the window showed an empty Secret Key, so it cannot be searched for".to_owned(),
        );
    }
    let kit_canary = Canary::from_text(&kit);
    drop(kit);

    // The login holds the canary values: its password is the canary. Its user name is shown by design, so it is no canary.
    let user = Canary::new("user");
    let login = Canary::new("login");
    must(
        "save the login that holds the canary values",
        window::save_login(
            &app,
            "Canary login",
            &user.text,
            "https://canary.invalid",
            &login.text,
        ),
    )?;
    let typed = Canary::new("unlock");
    let canaries = [&typed, &password, &kit_canary, &login];

    // The unlocked window, with the saved login on it, holds no canary.
    must(
        "the unlocked window holds no canary after the save",
        window_clean(&app, &canaries),
    )?;
    must("lock the vault", window::lock(&app))?;
    must(
        "the typed-secret steps on the locked window",
        typed_secret_at_unlock(&app, &typed, &canaries, before),
    )?;

    let log_path = app.log_path();
    let run_dir = app.run_dir();
    must("stop the app", app.stop_checked())?;

    // The run folder holds the app's log (its stdout and stderr). The disposable folder holds the vault, the app's logs
    // and its crash folder.
    scan_surface("app log", &log_path, &canaries)?;
    scan_surface("disposable data folder", fresh.target.root(), &canaries)?;
    scan_surface("run folder", &run_dir, &canaries)?;
    Ok(())
}

fn canary_scenario(sc: &Scenario) -> Step<()> {
    // The owner's text is read before anything writes the pasteboard, and is put back whatever the outcome.
    let prior = clipboard_text()?;
    // The safety check comes first: nothing is typed, saved or written before the folder is proved.
    let outcome = open_fresh(sc, "canary").and_then(|fresh| {
        clipboard_round_trip().and_then(|()| canary_journey(sc, &fresh, CLIPBOARD_PROBE))
    });
    let restored = write_clipboard(&prior);
    outcome.and(restored)
}

#[test]
fn a_typed_secret_never_reaches_the_window_the_accessibility_tree_the_clipboard_the_log_or_the_data(
) {
    match harness() {
        Ok(h) => {
            h.scenario("journey J-004", "fast", &[PLATFORM], |sc: &Scenario| {
                check(canary_scenario(sc))
            })
            .require_ran();
        }
        Err(error) => check(Err(error)),
    }
}
