//! What RightPass offers an agent on the command line (`rp` and `rightpass-engine`, RP-C74). The declaration is
//! `rightkit_vault_engine::contract`; these are RightPass's names and words.
use rightkit_agent_tools::app_contract::AppContract;
use rightkit_vault_engine::contract::{self, ContractApp, ContractSummaries};
use rightpass_protocol::{BUNDLE_ID, ENGINE_NAME, VAULT_CLI_APP};
use serde_json::json;

/// The contract, checked by its own rules when it is exported.
pub fn declaration() -> Result<AppContract, String> {
    contract::declaration(&ContractApp {
        engine: ENGINE_NAME,
        client: VAULT_CLI_APP,
        scheme: "rp",
        version: env!("CARGO_PKG_VERSION"),
        bundle_id: BUNDLE_ID,
        platforms: &["macos", "windows"],
        conventions: json!({
            "output": "One JSON object on standard output for each broker command.",
            "secrets": "Never pass a secret as an argument. The CLI has no operation to return stored credentials or item metadata. Use a separately authorized typed connector.",
        }),
        summaries: ContractSummaries {
            doctor:
                "Report engine version, data directory, contract version and registered methods.",
            browser_status:
                "Report for each browser whether the RightPass extension can reach the app.",
            status: "Report through the signed broker only whether a vault exists and is unlocked.",
            lock: "Lock the running vault immediately and drop all decrypted keys from memory.",
            list: "Unavailable in the direct-owner profile.",
            matches: "Unavailable in the direct-owner profile.",
            generate: "Generate a fresh random password using the vault engine's CSPRNG.",
            read: "Unavailable in the direct-owner profile.",
            totp: "Unavailable in the direct-owner profile.",
            run: "Unavailable in the direct-owner profile.",
            inject: "Unavailable in the direct-owner profile.",
        },
    })
}
