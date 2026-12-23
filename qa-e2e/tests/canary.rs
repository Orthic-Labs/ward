//! J-004 (P45): a secret never reaches the window (text, every element's attributes and values), the accessibility tree,
//! the clipboard, the app's log, the disposable data folder or the run folder, once the app has stopped. The canaries
//! are made at run time, are never printed, and are never written to a report. Driven through the owner door only, in
//! the app's window: the vault is created there, the login is saved there, and the vault is locked there.
//!
//! The journey runs only on a disposable target. The test creates a fresh data folder itself and passes its path to the
//! app through one environment key. `rightkit_qa::disposable::prove` checks the engine's own report (the tester identity, and a data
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
//! separate capture of it, and that is not verified here. Not covered here: export files, agent answers, the
//! `rp` command line, the browser native messaging host, the FFI boundary and the IPC boundary. Each needs its own surface.
//!
//! The owner's pasteboard is read before the journey and put back as text afterwards. Non-text contents are not kept.
//! `read_clipboard` turns a failed read into an empty text, so a probe is written and read back first; without that
//! round trip an empty read could not be told from a failed one, and the clipboard check would pass unproved.

use rightkit_qa::canary::{any_in, scan_surface, window_clean, Canary};
use rightkit_qa::clipboard;
use rightkit_qa::disposable::Disposable;
use rightkit_qa::harness::Scenario;
use rightpass_qa_e2e::*;

use rightpass_qa_e2e::support::app::{
    launch_dev_app, UNLOCK_ERROR, UNLOCK_PASSWORD, UNLOCK_SUBMIT,
};
use rightpass_qa_e2e::support::disposable::{open_fresh, refuses_unsafe_targets};
use rightpass_qa_e2e::support::window::VAULT;
use rightpass_qa_e2e::support::CANARY_PREFIX;

/// A fixed text with no secret in it. The pasteboard holds it before the copy chord, so the read must return it.
const CLIPBOARD_PROBE: &str = "rightpass-qa clipboard probe";

/// On the locked window: a wrong unlock typed into the form, the copy chord on that field, the submit, and then the
/// window and the clipboard searched for every canary. `before` is the pasteboard text the copy chord starts from.
fn typed_secret_at_unlock(
    app: &AppDriver,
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
    let pasted = clipboard::read()?;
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

    window_clean(app.owner(), canaries)?;
    if any_in(canaries, &pasted) {
        return Err("a secret is on the clipboard".to_owned());
    }
    Ok(())
}

/// Creates the vault in the window, saves the login that holds the canary values, locks the vault, runs the typed-secret
/// steps, stops the app and searches the surfaces that outlive it.
fn canary_journey(sc: &Scenario, fresh: &Disposable, before: &str) -> Step<()> {
    let mut app = must("launch the app", launch_dev_app(sc, fresh))?;
    must("the owner door reports health", app.assert_healthy())?;
    must("#root has rendered text", app.wait_text(ROOT))?;
    must(
        "the first-run legal gate, when the folder has none",
        app.accept_legal_gate_if_shown(&LEGAL, SETUP_FINISH),
    )?;

    // The vault password is typed into the create form; the Emergency Kit Secret Key is read from the window's kit step.
    let password = Canary::new(CANARY_PREFIX, "vault");
    let kit = must(
        "create the vault in the window",
        VAULT.create_vault(&app, &password.text),
    )?;
    if kit.trim().is_empty() {
        return Err(
            "the window showed an empty Secret Key, so it cannot be searched for".to_owned(),
        );
    }
    let kit_canary = Canary::from_text(&kit);
    drop(kit);

    // The login holds the canary values: its password is the canary. Its user name is shown by design, so it is no canary.
    let user = Canary::new(CANARY_PREFIX, "user");
    let login = Canary::new(CANARY_PREFIX, "login");
    must(
        "save the login that holds the canary values",
        VAULT.save_login(
            &app,
            "Canary login",
            &user.text,
            "https://canary.invalid",
            &login.text,
        ),
    )?;
    let typed = Canary::new(CANARY_PREFIX, "unlock");
    let canaries = [&typed, &password, &kit_canary, &login];

    // The unlocked window, with the saved login on it, holds no canary.
    must(
        "the unlocked window holds no canary after the save",
        window_clean(app.owner(), &canaries),
    )?;
    must("lock the vault", VAULT.lock_vault(&app))?;
    must(
        "the typed-secret steps on the locked window",
        typed_secret_at_unlock(&app, &typed, &canaries, before),
    )?;

    let log_path = app.log_path().to_path_buf();
    let run_dir = app.spec().run_dir.clone();
    must("stop the app", app.stop_checked())?;

    // The run folder holds the app's log (its stdout and stderr). The disposable folder holds the vault, the app's logs
    // and its crash folder.
    scan_surface("app log", &log_path, &canaries)?;
    scan_surface("disposable data folder", fresh.root(), &canaries)?;
    scan_surface("run folder", &run_dir, &canaries)?;
    Ok(())
}

fn canary_scenario(sc: &Scenario) -> Step<()> {
    // The owner's text is read before anything writes the pasteboard, and is put back whatever the outcome.
    clipboard::preserving(|| {
        // The safety check comes first: nothing is typed, saved or written before the folder is proved.
        open_fresh(sc, "canary").and_then(|fresh| {
            clipboard::round_trip(CLIPBOARD_PROBE)
                .and_then(|()| canary_journey(sc, &fresh, CLIPBOARD_PROBE))
        })
    })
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

#[test]
fn a_writing_journey_refuses_the_installed_app_and_a_folder_the_tester_does_not_serve() {
    match harness() {
        Ok(h) => {
            h.scenario("journey J-006", "fast", &[PLATFORM], |sc: &Scenario| {
                check(refuses_unsafe_targets(sc))
            })
            .require_ran();
        }
        Err(error) => check(Err(error)),
    }
}
