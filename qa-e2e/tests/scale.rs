//! P46 (C71): 10,000 synthetic logins, written to a CSV in the run's scratch folder and imported through the app's Import
//! and export screen into a disposable vault. Then the search, the keyboard and the accessible names of the main view on
//! that set, all in the window. The figures for the import and the search are printed as measurements. C71 defines no
//! thresholds, so this file sets no pass or fail on speed or memory. The app's process id is printed with the figures so
//! that a memory reader can use it; the engine is a child of the app and is not measured on its own.
//!
//! Every step runs in the app's window on a folder the test created and `disposable::prove` checked against the engine's
//! own report. The journey stops with `BLOCKED` before anything is typed or written if that check fails. The CSV holds
//! every synthetic password in plain text, so it is deleted as soon as the import has answered, on failure too.
//! J-005 is the same kind of run: it creates and locks a disposable vault in the window and reads the unlock form, never
//! the installed app's data.

use std::collections::HashSet;
use std::path::Path;
use std::time::Instant;

use rightkit_qa::harness::Scenario;
use rightkit_qa::owner_launch::RunningApp;
use rightpass_qa_e2e::support::{canary, synthetic};
use rightpass_qa_e2e::*;
use serde_json::Value;

use rightpass_qa_e2e::support::app::{
    DevApp, ITEM_ROW, UNLOCK_PASSWORD, UNLOCK_SUBMIT, VAULT_SEARCH,
};
use rightpass_qa_e2e::support::fresh::open_fresh;
use rightpass_qa_e2e::support::window::{self, ITEM_COUNT, NAV_ALL};

/// Tab presses from the password field until the submit button holds focus. The unlock form has two controls.
const UNLOCK_KEYBOARD_STOPS: usize = 12;
/// Tab presses from the top of the window to the search field, and then to its result. The sidebar has about twenty
/// buttons before the main view, so this is generous.
const MAIN_KEYBOARD_STOPS: usize = 60;
/// Only synthetic item 5000 carries these words.
const SEARCH_TEXT: &str = "synthetic site 05000";
const SEARCH_TITLE: &str = "Synthetic site 05000";
/// Every synthetic item carries this word.
const BROAD_TEXT: &str = "synthetic";
/// The CSV the import reads. It lives in its own scratch folder of the run and is deleted after the import.
const IMPORT_FILE: &str = "synthetic-logins.csv";
/// ARIA roles that a person must be able to name when a screen reader reaches them.
const NAMED_ROLES: [&str; 6] = [
    "button", "textbox", "checkbox", "combobox", "link", "switch",
];

/// One CSV field, quoted when it holds a comma, a quote or a line break.
fn csv_field(value: &str) -> String {
    if value.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_owned()
    }
}

/// Writes the header and `count` synthetic logins, in the columns the browser export format reads: name, url, username,
/// password and an empty note.
fn write_logins_csv(path: &Path, count: usize, key: u64) -> Step<()> {
    let mut text = String::from("name,url,username,password,note\n");
    for item in synthetic::items(count, key) {
        let row = [
            item.title,
            item.url,
            item.username,
            item.password,
            String::new(),
        ];
        let line: Vec<String> = row.iter().map(|field| csv_field(field)).collect();
        text.push_str(&line.join(","));
        text.push('\n');
    }
    std::fs::write(path, text).map_err(|error| format!("write the import file: {error}"))
}

/// Deletes the CSV. A file that is already gone is not an error; any other failure is.
fn remove_logins_csv(path: &Path) -> Step<()> {
    match std::fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("delete the import file: {error}")),
    }
}

/// The roles of the controls in `nodes` that have no accessible name.
fn unnamed_controls(nodes: &[Value]) -> Vec<String> {
    nodes
        .iter()
        .filter(|node| {
            node.get("role")
                .and_then(Value::as_str)
                .is_some_and(|role| NAMED_ROLES.contains(&role))
        })
        .filter(|node| {
            node.get("name")
                .and_then(Value::as_str)
                .is_none_or(|name| name.trim().is_empty())
        })
        .map(|node| {
            node.get("role")
                .and_then(Value::as_str)
                .map_or_else(String::new, str::to_owned)
        })
        .collect()
}

fn is_focused(app: &RunningApp, css: &str) -> Step<bool> {
    let probe = Locator::css(format!("{css}:focus"));
    let found = must("read the focused element", app.dom(&probe, false, None))?;
    Ok(found.count > 0)
}

/// Presses Tab until `css` holds keyboard focus, within `stops` presses.
fn tab_to(app: &RunningApp, css: &str, stops: usize) -> Step<()> {
    for _ in 0..stops {
        if is_focused(app, css)? {
            return Ok(());
        }
        must("press Tab", app.key("Tab", None))?;
    }
    if is_focused(app, css)? {
        return Ok(());
    }
    Err(format!(
        "keyboard focus never reached {css} in {stops} Tab presses"
    ))
}

/// Waits until the main view's item count reads `10,000` (the whole set, as the window words it).
fn wait_for_whole_set(app: &DevApp, what: &str) -> Step<()> {
    wait_until(what, UI, || {
        let text = app.text_of(ITEM_COUNT)?;
        Ok(text.contains("10,000").then_some(()))
    })
}

/// Waits until exactly one result row is on the page.
fn wait_for_one_row(app: &DevApp) -> Step<()> {
    wait_until("one result row", UI, || {
        Ok((app.count(ITEM_ROW)? == 1).then_some(()))
    })
}

/// Creates the vault in the window, imports the synthetic set through the Import and export screen, then searches,
/// reaches the one result from the keyboard, names every control, and prints the measurements.
fn scale_scenario(sc: &Scenario) -> Step<()> {
    let fresh = open_fresh(sc, "scale")?;
    let mut app = must("launch the app", DevApp::launch(sc, &fresh.target))?;
    must("the owner door reports health", app.assert_healthy())?;
    must("#root has rendered text", app.wait_root_text())?;
    must(
        "the first-run legal gate, when the folder has none",
        app.accept_legal_gate_if_shown(),
    )?;

    let master = canary::Canary::new("scale");
    drop(must(
        "create the vault in the window",
        window::create_vault(&app, &master.text),
    )?);

    // The CSV is written after the proof and removed whatever the import answers.
    let import_dir = sc.scratch("import");
    let csv = import_dir.join(IMPORT_FILE);
    let written = write_logins_csv(&csv, synthetic::COUNT, synthetic::fresh_seed());
    let imported = written.and_then(|()| window::import_csv(&app, &csv, synthetic::COUNT));
    let removed = remove_logins_csv(&csv);
    let import_ms = imported.and_then(|ms| removed.map(|()| ms))?;

    must(
        "show every item",
        window::go_to(&app, NAV_ALL, VAULT_SEARCH),
    )?;
    must(
        "the item count to report 10,000",
        wait_for_whole_set(&app, "the item count to report 10,000"),
    )?;

    must(
        "keyboard focus reaches the search field",
        tab_to(&app, VAULT_SEARCH, MAIN_KEYBOARD_STOPS),
    )?;
    let typing = Instant::now();
    must("type the search", app.owner().type_text(SEARCH_TEXT, None))?;
    must("the search to show one result", wait_for_one_row(&app))?;
    let ui_search_ms = typing.elapsed().as_millis();
    let title = must("read the result row", app.text_of(ITEM_ROW))?;
    if !title.contains(SEARCH_TITLE) {
        return Err("the search found an item other than synthetic item 05000".to_owned());
    }

    must("select the search text", app.owner().key("cmd+a", None))?;
    let broad_start = Instant::now();
    must(
        "type the broad search",
        app.owner().type_text(BROAD_TEXT, None),
    )?;
    must(
        "the broad search to show the whole set",
        wait_for_whole_set(&app, "the broad search to show the whole set"),
    )?;
    let ui_broad_ms = broad_start.elapsed().as_millis();

    must("select the search text", app.owner().key("cmd+a", None))?;
    must(
        "type the search again",
        app.owner().type_text(SEARCH_TEXT, None),
    )?;
    must(
        "the search to show one result again",
        wait_for_one_row(&app),
    )?;
    must(
        "keyboard focus reaches the result row",
        tab_to(&app, ITEM_ROW, MAIN_KEYBOARD_STOPS),
    )?;

    let tree = must("read the accessibility tree", app.owner().ax(None, None))?;
    if tree.truncated {
        return Err(
            "the accessibility tree was truncated, so the names were not fully read".to_owned(),
        );
    }
    let unnamed = unnamed_controls(&tree.nodes);
    if !unnamed.is_empty() {
        return Err(format!(
            "{} control(s) in the main view have no accessible name; roles: {}",
            unnamed.len(),
            unnamed.join(", ")
        ));
    }
    // Measurements only: C71 sets no threshold, so no pass or fail follows from these figures.
    eprintln!(
        "P46 measurements (no threshold set): items={} import_ms={import_ms} ui_search_ms={ui_search_ms} \
         ui_broad_ms={ui_broad_ms} app_pid={}",
        synthetic::COUNT,
        app.pid()
    );

    must("stop the app", app.stop_checked())?;
    Ok(())
}

/// J-005 on a disposable vault: the vault is created and locked in the window, then Tab reaches the unlock form's
/// controls and every control is named. No secret is typed after the create form; the vault's password is made at run
/// time and is never printed.
fn keyboard_scenario(sc: &Scenario) -> Step<()> {
    let fresh = open_fresh(sc, "keyboard")?;
    let mut app = must("launch the app", DevApp::launch(sc, &fresh.target))?;
    must("the owner door reports health", app.assert_healthy())?;
    must("#root has rendered text", app.wait_root_text())?;
    must(
        "the first-run legal gate, when the folder has none",
        app.accept_legal_gate_if_shown(),
    )?;

    let password = canary::Canary::new("keyboard");
    drop(must(
        "create the vault in the window",
        window::create_vault(&app, &password.text),
    )?);
    must("lock the vault", window::lock(&app))?;

    must("focus the password field", app.press(UNLOCK_PASSWORD))?;
    tab_to(&app, UNLOCK_SUBMIT, UNLOCK_KEYBOARD_STOPS)?;

    let tree = must("read the accessibility tree", app.owner().ax(None, None))?;
    if tree.truncated {
        return Err(
            "the accessibility tree was truncated, so the names were not fully read".to_owned(),
        );
    }
    let unnamed = unnamed_controls(&tree.nodes);
    if !unnamed.is_empty() {
        return Err(format!(
            "{} control(s) in the window have no accessible name; roles: {}",
            unnamed.len(),
            unnamed.join(", ")
        ));
    }

    must("stop the app", app.stop_checked())?;
    Ok(())
}

#[test]
fn the_unlock_form_is_reachable_by_keyboard_and_every_control_is_named() {
    match harness() {
        Ok(h) => {
            h.scenario("journey J-005", "fast", &[PLATFORM], |sc: &Scenario| {
                check(keyboard_scenario(sc))
            })
            .require_ran();
        }
        Err(error) => check(Err(error)),
    }
}

#[test]
fn ten_thousand_items_import_search_and_stay_keyboard_reachable_with_named_controls() {
    match harness() {
        Ok(h) => {
            h.scenario("journey P46", "fast", &[PLATFORM], |sc: &Scenario| {
                check(scale_scenario(sc))
            })
            .require_ran();
        }
        Err(error) => check(Err(error)),
    }
}

#[test]
fn the_synthetic_set_holds_ten_thousand_distinct_items_with_reserved_addresses() {
    let items: Vec<synthetic::SyntheticItem> =
        synthetic::items(synthetic::COUNT, synthetic::fresh_seed()).collect();
    assert_eq!(items.len(), synthetic::COUNT, "the synthetic set size");

    let titles: HashSet<&str> = items.iter().map(|item| item.title.as_str()).collect();
    assert_eq!(titles.len(), synthetic::COUNT, "every title is distinct");

    let passwords: HashSet<&str> = items.iter().map(|item| item.password.as_str()).collect();
    assert_eq!(
        passwords.len(),
        synthetic::COUNT,
        "every password is distinct"
    );

    assert!(
        items
            .iter()
            .all(|item| item.url.ends_with(".invalid") && item.username.starts_with("tester-")),
        "every address uses the reserved .invalid domain"
    );
}
