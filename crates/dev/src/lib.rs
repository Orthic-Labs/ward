//! The tester copy's identity: its own data folder, credential store namespaces and local services, so a test session
//! only ever holds a synthetic vault and cannot reach the owner's.

use rightkit_roots::mode::AppId;
use rightpass_protocol::{run_as, Identity};

/// The first argument that makes the tester executable run as its own engine.
pub const ENGINE_ARG: &str = "--engine";

/// Names the data folder of one QA run, `<tester root>/<name>`: a new name starts on a new folder, and the same name
/// opens the same folder again. The value is one name, never a path. Unset, the tester root itself is used. No folder is
/// ever cleared or deleted. The engine is a child of the window and inherits it.
pub const RUN_ENV: &str = "RIGHTPASS_DEV_RUN";

/// Enables the SQLite witness exclusively on a named tester run, never installed.
pub const NATIVE_RECORD_ENV: &str = "RIGHTPASS_DEV_NATIVE_RECORD_STORE";

pub fn native_record_store_requested() -> bool {
    if rightpass_env::value(NATIVE_RECORD_ENV).as_deref() != Some(std::ffi::OsStr::new("1")) {
        return false;
    }
    let requested = rightpass_env::value(RUN_ENV);
    let admitted = requested.as_ref().is_some_and(|name| {
        rightkit_qa_host::isolated::run_folder(TESTER_ROOT, RUN_ENV, Some(name.clone()))
            .is_ok_and(|folder| folder != TESTER_ROOT)
    });
    rightkit_qa_host::isolated::or_exit(
        "rightpass-dev",
        if admitted {
            Ok(())
        } else {
            Err("native record qualification requires a fresh named tester run".to_string())
        },
    );
    true
}

/// The tester's folder beside the installed app's.
const TESTER_ROOT: &str = "rightpass-dev";

const DEV: Identity = Identity {
    app: AppId::new("rightpass")
        .with_dev_dir(TESTER_ROOT)
        .dev_variant(),
    name: "rightpass-dev",
    engine: "rightpass-dev",
    engine_args: &[ENGINE_ARG],
};

fn tester(folder: &'static str) -> Identity {
    Identity {
        app: AppId::new("rightpass").with_dev_dir(folder).dev_variant(),
        ..DEV
    }
}

/// Takes the tester identity, or ends the process: running on as the installed app would open the owner's vault.
pub fn become_dev() {
    let taken =
        rightkit_qa_host::isolated::run_folder(TESTER_ROOT, RUN_ENV, rightpass_env::value(RUN_ENV))
            .and_then(|folder| run_as(tester(folder)));
    rightkit_qa_host::isolated::or_exit("rightpass-dev", taken);
}

#[cfg(test)]
mod run_folder_tests {
    use super::*;
    use rightkit_qa_host::isolated::run_folder;

    #[test]
    fn a_run_names_one_folder_under_the_tester_root_and_nothing_else() {
        let folder = |name: &str| run_folder(TESTER_ROOT, RUN_ENV, Some(name.into()));
        assert_eq!(folder("run-18f-42"), Ok("rightpass-dev/run-18f-42"));
        for refused in [
            "",
            "run-",
            "run-a-",
            "data",
            "..",
            "run-..",
            "run-a/../..",
            "run-a\\b",
            "/run-a",
            "run-A",
        ] {
            assert!(folder(refused).is_err(), "{refused}");
        }
    }
}
