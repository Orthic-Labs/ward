//! The disposable target of the journeys that write: a fresh folder under the run's scratch, proved by the tester
//! engine's own `doctor` answer before it is returned. The vault itself is made by the app, in its window, inside it.
use std::time::Duration;

use rightkit_qa::disposable::{prove, Disposable, IdentityProof};
use rightkit_qa::engine::EngineTarget;
use rightkit_qa::harness::Scenario;
use rightkit_qa::util::canonical_plain;

use super::app::dev_ui_binary;
use crate::{data_root, must, Step};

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
