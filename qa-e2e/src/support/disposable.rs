//! The disposable target of the journeys that write: a fresh folder under the run's scratch, proved by the tester
//! engine's own `doctor` answer before it is returned. The vault itself is made by the app, in its window, inside it.
use std::time::Duration;

use rightkit_qa::disposable::{prove, Disposable, IdentityProof};
use rightkit_qa::engine::EngineTarget;
use rightkit_qa::harness::Scenario;
use rightkit_qa::owner_launch::{installed_binary, tester_binary};
use rightkit_qa::util::canonical_plain;

use super::app::dev_ui_binary;
use crate::{data_root, must, qa_config, Step};

/// The environment key that names the data folder. Only the tester build reads it; the installed app ignores it and
/// would use the owner's real data, so the installed app is never driven with a disposable target.
pub const DATA_ROOT_ENV: &str = "RIGHTKIT_QA_DATA_ROOT";
/// The identity the tester build reports. A disposable engine must report it before any vault is written.
pub const DEV_IDENTITY: &str = "rightpass-dev";
/// The tester executable runs as its own engine under `--engine`; proving any other file would say nothing about the one
/// the journey then drives.
const DOCTOR: [&str; 2] = ["--engine", "doctor"];
const DOCTOR_TIMEOUT: Duration = Duration::from_secs(60);

/// A new disposable folder under the run's scratch, proved before it is returned.
pub fn open_fresh(sc: &Scenario, label: &str) -> Step<Disposable> {
    let engine = EngineTarget::new(must(
        "resolve the tester engine",
        canonical_plain(&dev_ui_binary()?),
    )?);
    let target = Disposable::create(&sc.scratch("disposable"), label)?;
    let real = data_root()?;
    let proof = IdentityProof {
        env_key: DATA_ROOT_ENV,
        identity: DEV_IDENTITY,
        doctor_args: &DOCTOR,
        real_data_root: &real,
        timeout: DOCTOR_TIMEOUT,
    };
    prove(&engine, &target, &proof, sc.tracker())?;
    Ok(target)
}

/// The start of a writing journey refuses what is not the tester's: the installed app named as the tester build, and a
/// scratch folder the tester engine does not serve. Only `doctor` runs, which opens no user data; no app is launched and
/// no vault is opened, whatever the answers are.
pub fn refuses_unsafe_targets(sc: &Scenario) -> Step<()> {
    let config = qa_config()?;
    let installed = must("resolve the installed app", installed_binary(&config))?;
    refused(
        "the installed app as the tester build",
        "the named binary is the installed app",
        tester_binary(
            &config,
            "the tester build",
            Some(installed.into_os_string()),
        )
        .map_err(|error| error.to_string()),
    )?;

    let engine = EngineTarget::new(must(
        "resolve the tester engine",
        canonical_plain(&dev_ui_binary()?),
    )?);
    let unserved = Disposable::create(&sc.scratch("disposable"), "unserved")?;
    let real = data_root()?;
    let proof = IdentityProof {
        // No program reads a folder from this key, so the engine reports its own.
        env_key: "RIGHTPASS_QA_NOT_A_DATA_ROOT",
        identity: DEV_IDENTITY,
        doctor_args: &DOCTOR,
        real_data_root: &real,
        timeout: DOCTOR_TIMEOUT,
    };
    refused(
        "a folder the tester engine does not serve",
        "the engine's data root is not the disposable folder",
        prove(&engine, &unserved, &proof, sc.tracker()),
    )
}

/// `Ok` only when `answer` is the refusal that says `reason`: another error would prove nothing.
fn refused<T>(what: &str, reason: &str, answer: Result<T, String>) -> Step<()> {
    match answer {
        Err(said) if said.starts_with("BLOCKED") && said.contains(reason) => Ok(()),
        Err(said) => Err(format!("{what}: refused for another reason: {said}")),
        Ok(_) => Err(format!("{what}: accepted")),
    }
}
