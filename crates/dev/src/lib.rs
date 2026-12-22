//! The tester copy's identity: its own data folder, credential store namespaces and local services, so a test session
//! only ever holds a synthetic vault and cannot reach the owner's.

use rightkit_roots::mode::AppId;
use rightpass_protocol::{run_as, Identity};

/// The first argument that makes the tester executable run as its own engine.
pub const ENGINE_ARG: &str = "--engine";

const DEV: Identity = Identity {
    app: AppId::new("rightpass")
        .with_dev_dir("rightpass-dev")
        .dev_variant(),
    name: "rightpass-dev",
    engine: "rightpass-dev",
    engine_args: &[ENGINE_ARG],
};

/// Takes the tester identity, or ends the process: running on as the installed app would open the owner's vault.
pub fn become_dev() {
    if let Err(error) = run_as(DEV) {
        eprintln!("rightpass-dev: {error}");
        std::process::exit(3);
    }
}
