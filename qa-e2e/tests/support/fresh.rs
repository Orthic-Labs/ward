//! The one way a journey starts writing: a disposable folder the test created, proved by the engine's own `doctor`
//! answer, and a vault the engine makes inside it. Nothing is typed or written before `prove` has passed.
use std::path::PathBuf;

use rightkit_qa::engine::EngineTarget;
use rightkit_qa::harness::Scenario;
use rightpass_qa_e2e::{must, Step};

use super::disposable::{engine_target, prove, Disposable};
use super::engine::Engine;

/// A proved disposable folder, the tester engine that serves it, and the file that keeps every byte of engine stderr.
pub struct Fresh {
    pub engine: EngineTarget,
    pub target: Disposable,
    pub spill: PathBuf,
}

/// A new disposable folder under the run's scratch, proved before it is returned.
pub fn open_fresh(sc: &Scenario, label: &str) -> Step<Fresh> {
    let engine = engine_target()?;
    let target = Disposable::create(&sc.scratch("disposable"), label)?;
    prove(&engine, &target, sc.tracker())?;
    let spill = sc.scratch("engine").join("stderr.txt");
    Ok(Fresh {
        engine,
        target,
        spill,
    })
}

/// Makes the vault on `fresh` under `password`, locks it and stops the engine. Returns the Emergency Kit Secret Key
/// the engine answered with; the caller must not print it.
pub fn locked_vault(sc: &Scenario, fresh: &Fresh, password: &str) -> Step<String> {
    let mut engine = Engine::start(
        &fresh.engine,
        fresh.target.env(),
        sc.tracker(),
        &fresh.spill,
    )?;
    let kit = must(
        "create the vault in the disposable folder",
        engine.create_vault(password),
    )?;
    must("lock the vault", engine.lock())?;
    must("stop the engine", engine.stop())?;
    Ok(kit)
}
