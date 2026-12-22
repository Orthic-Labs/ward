//! P46 (C71): 10,000 synthetic items through the engine on a disposable folder, then the search, the keyboard and the
//! accessible names of the main view on that set. The figures for seeding and search are recorded as measurements. C71
//! defines no thresholds, so this file sets no pass or fail on speed or memory. The engine's own memory is not measured
//! here: the harness reads only its own process figures, and the engine's pid is printed with the figures so that a
//! memory reader can use it (see the P46 report).
//!
//! Every write goes to a folder the test created and `disposable::prove` checked against the engine's own report. The
//! journey stops with `BLOCKED` before the first item is saved if that check fails. J-005 is the same kind of run: it
//! reads the unlock form of a disposable vault, never the installed app's data.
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
#[path = "support/synthetic.rs"]
mod synthetic;

use std::collections::HashSet;
use std::time::Instant;

use rightkit_qa::harness::Scenario;
use rightkit_qa::owner_launch::RunningApp;
use rightpass_qa_e2e::*;
use serde_json::Value;

use app::{DevApp, ITEM_ROW, UNLOCK_PASSWORD, UNLOCK_SUBMIT, VAULT_SEARCH};
use disposable::Disposable;
use engine::Engine;
use fresh::{locked_vault, open_fresh};

/// Tab presses from the password field until the submit button holds focus. The unlock form has two controls.
const UNLOCK_KEYBOARD_STOPS: usize = 12;
/// Tab presses from the top of the main view to the search field and then to its result. The main view has a
/// navigation column before the search field, so this is generous.
const MAIN_KEYBOARD_STOPS: usize = 40;
/// Only synthetic item 5000 carries these words.
const SEARCH_TEXT: &str = "synthetic site 05000";
const SEARCH_TITLE: &str = "Synthetic site 05000";
/// ARIA roles that a person must be able to name when a screen reader reaches them.
const NAMED_ROLES: [&str; 6] = [
    "button", "textbox", "checkbox", "combobox", "link", "switch",
];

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
                .unwrap_or_default()
                .to_owned()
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

/// Creates the vault on a fresh disposable folder, seeds it, searches it and locks it. Returns the folder and the
/// master password so the app can unlock the same vault.
fn seed_and_search(sc: &Scenario) -> Step<(Disposable, canary::Canary)> {
    let tracker = sc.tracker();
    let fresh = open_fresh(sc, "scale")?;
    let target = fresh.target;

    let master = canary::Canary::new("scale");
    let mut engine = Engine::start(&fresh.engine, target.env(), tracker, &fresh.spill)?;
    drop(must("create the vault", engine.create_vault(&master.text))?);

    let seeding = Instant::now();
    let mut seeded = 0usize;
    for (index, item) in synthetic::items(synthetic::COUNT, synthetic::fresh_seed()).enumerate() {
        engine
            .save_login(&item.title, &item.username, &item.url, &item.password)
            .map_err(|error| format!("seed item {index}: {error}"))?;
        seeded += 1;
    }
    let seed_ms = seeding.elapsed().as_millis();
    if seeded != synthetic::COUNT {
        return Err(format!("seeded {seeded} items, not {}", synthetic::COUNT));
    }

    let searching = Instant::now();
    let hits = must("search the seeded vault", engine.search(SEARCH_TEXT))?;
    let search_ms = searching.elapsed().as_millis();
    if hits.len() != 1 {
        return Err(format!("the search found {} items, not 1", hits.len()));
    }
    let title = hits
        .first()
        .and_then(|hit| hit.get("title"))
        .and_then(Value::as_str)
        .unwrap_or_default();
    if title != SEARCH_TITLE {
        return Err("the search found an item other than synthetic item 05000".to_owned());
    }

    let broad_start = Instant::now();
    let broad = must("search the whole set", engine.search("synthetic"))?;
    let broad_ms = broad_start.elapsed().as_millis();

    let engine_pid = engine.pid();
    must("lock the vault", engine.lock())?;
    must("stop the engine", engine.stop())?;
    // Measurements only: C71 sets no threshold, so no pass or fail follows from these figures.
    eprintln!(
        "P46 measurements (no threshold set): items={seeded} seed_ms={seed_ms} engine_search_ms={search_ms} \
         engine_broad_hits={} engine_broad_ms={broad_ms} engine_pid={engine_pid}",
        broad.len()
    );
    Ok((target, master))
}

/// The main view on the seeded set: unlock, search from the keyboard, reach the one result, and name every control.
fn scale_scenario(sc: &Scenario) -> Step<()> {
    let (target, master) = seed_and_search(sc)?;

    let mut app = must("launch the tester build", DevApp::launch(sc, &target))?;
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
        "type the vault password",
        app.owner().type_text(&master.text, None),
    )?;
    must("submit the unlock form", app.press(UNLOCK_SUBMIT))?;
    must("the main view to appear", app.wait_present(VAULT_SEARCH))?;

    tab_to(&app, VAULT_SEARCH, MAIN_KEYBOARD_STOPS)?;
    let typing = Instant::now();
    must("type the search", app.owner().type_text(SEARCH_TEXT, None))?;
    must(
        "the search to show one result",
        wait_until("one result row", UI, || {
            Ok((app.count(ITEM_ROW)? == 1).then_some(()))
        }),
    )?;
    let ui_search_ms = typing.elapsed().as_millis();
    tab_to(&app, ITEM_ROW, MAIN_KEYBOARD_STOPS)?;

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
    eprintln!("P46 measurement (no threshold set): ui_search_ms={ui_search_ms}");

    must("stop the app", app.stop_checked())?;
    Ok(())
}

/// J-005 on a disposable vault, read only: Tab reaches the unlock form's controls and every control is named. No secret
/// is typed; the vault's password is made at run time and only used to create the vault.
fn keyboard_scenario(sc: &Scenario) -> Step<()> {
    let fresh = open_fresh(sc, "keyboard")?;
    let password = canary::Canary::new("keyboard");
    drop(locked_vault(sc, &fresh, &password.text)?);

    let mut app = must("launch the tester build", DevApp::launch(sc, &fresh.target))?;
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
    harness()
        .expect("the QA harness")
        .scenario("journey J-005", "fast", &[PLATFORM], |sc: &Scenario| {
            check(keyboard_scenario(sc))
        })
        .require_ran();
}

#[test]
fn ten_thousand_items_seed_search_and_stay_keyboard_reachable_with_named_controls() {
    harness()
        .expect("the QA harness")
        .scenario("journey P46", "fast", &[PLATFORM], |sc: &Scenario| {
            check(scale_scenario(sc))
        })
        .require_ran();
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
