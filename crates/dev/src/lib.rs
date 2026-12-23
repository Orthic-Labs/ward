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

/// The folder of the run `name`, under the tester root. Only `run-` followed by lower-case letters, digits and inner
/// hyphens is taken, so no value can name a folder outside that root.
fn run_folder(name: &str) -> Result<String, String> {
    let tail = name.strip_prefix("run-").unwrap_or_default();
    let plain = !tail.is_empty()
        && name.len() <= 64
        && !tail.ends_with('-')
        && tail
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    if plain {
        Ok(format!("{TESTER_ROOT}/{name}"))
    } else {
        Err(format!("{RUN_ENV} is not the name of a tester run"))
    }
}

fn tester(run: Option<&str>) -> Result<Identity, String> {
    let Some(run) = run else {
        return Ok(DEV);
    };
    // Leaked once per process: the identity holds its folder name for the life of the process.
    let folder: &'static str = Box::leak(run_folder(run)?.into_boxed_str());
    Ok(Identity {
        app: AppId::new("rightpass").with_dev_dir(folder).dev_variant(),
        ..DEV
    })
}

/// Takes the tester identity, or ends the process: running on as the installed app would open the owner's vault.
pub fn become_dev() {
    let run = rightpass_env::value(RUN_ENV)
        .map(|value| {
            value
                .into_string()
                .map_err(|_| format!("{RUN_ENV} is not text"))
        })
        .transpose();
    let identity = run.and_then(|run| tester(run.as_deref()));
    if let Err(error) = identity.and_then(run_as) {
        eprintln!("rightpass-dev: {error}");
        std::process::exit(3);
    }
}

#[cfg(test)]
mod run_folder_tests {
    use super::*;

    #[test]
    fn a_run_names_one_folder_under_the_tester_root_and_nothing_else() {
        assert_eq!(
            run_folder("run-18f-42").as_deref(),
            Ok("rightpass-dev/run-18f-42")
        );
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
            assert!(run_folder(refused).is_err(), "{refused}");
        }
    }
}
