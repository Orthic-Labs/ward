//! Agent access in the engine: builds the `rightkit-vault-agent` module with this app's connectors and halt marker, and
//! hands it to RightKit, which wires it to the vault command set and to the SSH endpoints.
//!
//! The agent label the broker maps to the nine agent methods is [`crate::owner::AGENT_APP`]. No secret leaves the
//! engine through any of this: `vault.agent.call` runs the connector gateway in this process.
use std::path::PathBuf;
use std::sync::Arc;

use rightkit_password_vault::engine::AgentHook;
use rightkit_vault_agent::{AgentConfig, AgentEngine};
use rightkit_vault_connectors::HttpTransport;
use rightkit_vault_engine::agent_ssh;
use rightkit_vault_engine::ssh::{SshDirectory, SshWake};

/// The agent module, shared by the vault command set (as its hook) and the SSH endpoints (as their directory).
pub struct AgentAccess {
    engine: Arc<AgentEngine>,
}

impl AgentAccess {
    /// The standard connectors over the system HTTP transport. No custom connector definitions yet: the owner's
    /// trusted store for them does not exist, so the list is empty rather than read from anywhere else.
    /// `halt_marker` is the file that keeps the owner's stop across a restart.
    pub fn new(halt_marker: PathBuf) -> Result<AgentAccess, String> {
        let engine = AgentEngine::new(AgentConfig {
            transport: Arc::new(HttpTransport::new()),
            custom_connectors: Vec::new(),
            clock: None,
            halt_marker: Some(halt_marker),
        })
        .map_err(|e| format!("agent engine: {e}"))?;
        Ok(AgentAccess {
            engine: Arc::new(engine),
        })
    }

    /// The hook to install with `VaultCommands::with_agent`. `wake` is poked after anything that can change which
    /// principals have an SSH endpoint.
    pub fn hook(&self, wake: SshWake) -> Arc<dyn AgentHook> {
        agent_ssh::notifying_hook(Arc::clone(&self.engine), wake)
    }

    /// The directory the SSH endpoints reconcile against.
    pub fn ssh_directory(&self) -> Arc<dyn SshDirectory> {
        agent_ssh::ssh_directory(Arc::clone(&self.engine))
    }
}
