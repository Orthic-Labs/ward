//! What the journeys share: the disposable target, the app on it, its window, and the values they look for.
pub mod app;
pub mod disposable;
pub mod window;

/// The first word of every run-time secret canary.
pub const CANARY_PREFIX: &str = "rpqa";
