//! What RightPass offers an agent on the command line (`rp` and `rightpass-engine`, RP-C74), as the typed declaration of
//! `rightkit-agent-tools`. A stored secret leaves only through the four tools that need the owner's approval in the
//! window, once for each run; every vault call goes through the signed per-user broker.
use rightkit_agent_tools::app_contract::{
    AppContract, AppEffect, AppTool, ToolUse, APP_CONTRACT_SCHEMA_ID, APP_CONTRACT_VERSION,
};
use rightpass_protocol::{BUNDLE_ID, ENGINE_NAME};
use serde_json::{json, Value};

/// The contract, checked by its own rules when it is exported.
pub fn declaration() -> Result<AppContract, String> {
    let contract = AppContract {
        contract: format!("{ENGINE_NAME}-cli"),
        contract_version: APP_CONTRACT_VERSION,
        schema: APP_CONTRACT_SCHEMA_ID.to_string(),
        app: ENGINE_NAME.to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        bundle_id: BUNDLE_ID.to_string(),
        platforms: vec!["macos".to_string(), "windows".to_string()],
        exit_codes: json!({
            "rightpass-engine": { "0": "ok", "1": "state not reached", "2": "refused or bad usage", "3": "no result known" },
            "rp": {
                "0": "ok", "10": "approval required", "11": "denied", "12": "unavailable", "13": "expired",
                "14": "invalid request", "15": "transport failure",
            },
        }),
        conventions: json!({
            "output": "One JSON object on standard output. rp read, rp totp, rp run and rp inject write the value, the program's output or the filled text there instead, and a failure as JSON on standard error.",
            "secrets": "Never pass a secret as an argument. Name it with an rp://collection/item/field reference.",
        }),
        tools: tools(),
        obligations: None,
    };
    contract.validate()?;
    Ok(contract)
}

fn tools() -> Vec<AppTool> {
    let one = |about: &str| json!({ "type": "array", "items": { "type": "string", "description": about }, "minItems": 1, "maxItems": 1 });
    let none = || json!({ "type": "array", "maxItems": 0 });
    vec![
        AppTool::for_use(
            "doctor",
            "Report engine version, data directory, contract version and registered methods.",
            none(),
            object(),
            ToolUse::Read,
        ),
        AppTool::for_use(
            "browser.status",
            "Report for each browser whether the RightPass extension can reach the app.",
            none(),
            object(),
            ToolUse::Read,
        ),
        AppTool::for_use(
            "rp status",
            "Report vault lock state, account and item count through the signed broker.",
            none(),
            object(),
            ToolUse::Read,
        ),
        AppTool::for_use(
            "rp lock",
            "Lock the running vault immediately and drop all decrypted keys from memory.",
            none(),
            object(),
            ToolUse::Lock,
        ),
        AppTool::for_use(
            "rp list",
            "List non-secret item summaries (titles, usernames, origins, field names) from the unlocked vault.",
            json!({
                "type": "array",
                "description": "nothing, or --query and the words to filter by",
                "oneOf": [
                    { "maxItems": 0 },
                    { "prefixItems": [{ "const": "--query" }, { "type": "string" }], "minItems": 2, "maxItems": 2 },
                ],
            }),
            object(),
            ToolUse::Read,
        ),
        AppTool::for_use(
            "rp match",
            "Find non-secret vault items matching an exact https origin.",
            one("a URL or an https origin"),
            object(),
            ToolUse::Read,
        ),
        AppTool::for_use(
            "rp generate",
            "Generate a fresh random password using the vault engine's CSPRNG.",
            json!({ "type": "array", "description": "--length <n> and --no-symbols, each at most once", "maxItems": 3 }),
            object(),
            ToolUse::Generate,
        ),
        AppTool::for_use(
            "rp read",
            "Print one field of an item, named by an rp:// reference, after the owner approves it in the window.",
            one("rp://collection/item/field"),
            plain(),
            ToolUse::Secret(AppEffect::Read),
        ),
        AppTool::for_use(
            "rp totp",
            "Print an item's current one-time code after the owner approves it in the window.",
            one("collection/item"),
            plain(),
            ToolUse::Secret(AppEffect::Read),
        ),
        AppTool::for_use(
            "rp run",
            "Run a program with a .env profile's secrets in its environment after the owner approves that program.",
            json!({ "type": "array", "description": "[--env-file <path>] -- <program> [arguments]", "minItems": 2 }),
            plain(),
            ToolUse::Secret(AppEffect::Write),
        ),
        AppTool::for_use(
            "rp inject",
            "Fill a template's secret references after the owner approves them in the window.",
            json!({ "type": "array", "description": "--in <template> [--out <file> [--force]]", "minItems": 2, "maxItems": 5 }),
            plain(),
            ToolUse::Secret(AppEffect::Write),
        ),
    ]
}

fn object() -> Value {
    json!({ "type": "object" })
}

fn plain() -> Value {
    json!({ "type": "string" })
}
