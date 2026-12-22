//! The one way a journey starts writing: a disposable folder the test created and proved by the engine's own `doctor`
//! answer. Nothing is typed or written before `prove` has passed. The vault itself is made by the app, in its window,
//! inside that folder.
use rightkit_qa::harness::Scenario;

use crate::Step;

use super::disposable::{engine_target, prove, Disposable};

/// A proved disposable folder. The app is launched on it with the folder's environment key.
pub struct Fresh {
    pub target: Disposable,
}

/// A new disposable folder under the run's scratch, proved before it is returned.
pub fn open_fresh(sc: &Scenario, label: &str) -> Step<Fresh> {
    let engine = engine_target()?;
    let target = Disposable::create(&sc.scratch("disposable"), label)?;
    prove(&engine, &target, sc.tracker())?;
    Ok(Fresh { target })
}
