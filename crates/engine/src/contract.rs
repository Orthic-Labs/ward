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
            "output": "One JSON object on standard output. rp read, rp totp, rp run and rp inject write the value, the program's output or the filled text there instead, and a failure as JSON on standard error.",
            "secrets": "Never pass a secret as an argument. Name it with an rp://collection/item/field reference.",
        }),
        summaries: ContractSummaries {
            doctor: "Report engine version, data directory, contract version and registered methods.",
            browser_status: "Report for each browser whether the RightPass extension can reach the app.",
            status: "Report through the signed broker whether a vault exists and is unlocked, its account and its device unlock.",
            lock: "Lock the running vault immediately and drop all decrypted keys from memory.",
            list: "List non-secret item summaries (titles, usernames, origins, field names) from the unlocked vault.",
            matches: "Find non-secret vault items matching an exact https origin.",
            generate: "Generate a fresh random password using the vault engine's CSPRNG.",
            read: "Print one field of an item, named by an rp:// reference, after the owner approves it in the window.",
            totp: "Print an item's current one-time code after the owner approves it in the window.",
            run: "Run a program with a .env profile's secrets in its environment after the owner approves that program.",
            inject: "Fill a template's secret references after the owner approves them in the window.",
        },
    })
}
