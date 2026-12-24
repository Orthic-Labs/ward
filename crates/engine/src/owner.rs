//! Who owns the vault broker: the code-signing identity every caller of the engine's broker must carry. This is the
//! ONE place the app takes it from. The names the broker is published under live in `rightpass-protocol`, shared with `rp`.
//!
//! The broker (rightkit-password-vault `broker`) checks, on every call, that the process on the other end of the
//! connection is signed by [`policy`]. A value that is empty or malformed never matches. The window is not affected: it
//! reaches the vault through the engine's stdio, which is the supervised child's own pipe.
//!
//! The identities are the suite's release signers, `rightkit_daemon::suite_peer_policy`: the release certificates' own
//! names, not a development identity. An unsigned local build is refused by design.
use rightkit_daemon::PeerPolicy;

pub use rightpass_protocol::{
    VAULT_AGENT_APP as AGENT_APP, VAULT_CLI_APP as CLI_APP, VAULT_EXTENSION_APP as EXTENSION_APP,
    VAULT_WINDOW_APP as WINDOW_APP,
};

/// The signers the broker admits: the suite's macOS team and its Windows Authenticode signer.
pub fn policy() -> PeerPolicy {
    rightkit_daemon::suite_peer_policy()
}

#[cfg(test)]
mod tests {
    use super::*;
    use rightkit_daemon::SigningIdentity;

    /// RightPass's release signers as literals: a RightKit version that changes, adds or removes one fails here.
    #[test]
    fn the_broker_admits_exactly_the_release_signers() {
        let expected = PeerPolicy::signed_by(SigningIdentity::MacTeamId("6KLGD3LLKF".to_string()))
            .or_signed_by(SigningIdentity::WindowsCommonName(
                "Damned Ventures LLC".to_string(),
            ));
        assert_eq!(policy(), expected);
    }
}
