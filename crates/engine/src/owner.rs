//! Who owns the vault broker: the code-signing identity every caller of the engine's broker must carry. This is the
//! ONE place it appears. The names the broker is published under live in `rightpass-protocol`, shared with `rp`.
//!
//! The broker (rightkit-password-vault `broker`) checks, on every call, that the process on the other end of the
//! connection is signed by [`policy`]. A value that is empty or malformed never matches. The window is not affected: it
//! reaches the vault through the engine's stdio, which is the supervised child's own pipe.
//!
//! Both are the release certificates' own names, read from signed suite binaries (`codesign -dvv`,
//! `Get-AuthenticodeSignature`), not a development identity. An unsigned local build is refused by design.
use rightkit_daemon::{PeerPolicy, SigningIdentity};

pub use rightpass_protocol::{
    VAULT_AGENT_APP as AGENT_APP, VAULT_CLI_APP as CLI_APP, VAULT_EXTENSION_APP as EXTENSION_APP,
    VAULT_WINDOW_APP as WINDOW_APP,
};

/// Apple team identifier of the Developer ID certificate that signs RightPass.
pub const MAC_TEAM_ID: &str = "6KLGD3LLKF";
/// Common name of the Authenticode leaf signer of the RightPass release.
pub const WINDOWS_SIGNER_COMMON_NAME: &str = "Damned Ventures LLC";

/// The signers the broker admits: the macOS team and the Windows Authenticode signer of the same product.
pub fn policy() -> PeerPolicy {
    PeerPolicy::signed_by(SigningIdentity::MacTeamId(MAC_TEAM_ID.to_string())).or_signed_by(
        SigningIdentity::WindowsCommonName(WINDOWS_SIGNER_COMMON_NAME.to_string()),
    )
}

// An empty name would admit nobody, or be read as "any signer" by a later change.
const _: () = assert!(!MAC_TEAM_ID.is_empty() && !WINDOWS_SIGNER_COMMON_NAME.is_empty());
