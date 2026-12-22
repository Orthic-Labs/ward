//! What RightPass offers an agent on the command line (`rp` and `rightpass-engine`, RP-C74), as the typed declaration of
//! `rightkit-agent-tools`. A stored secret leaves only through the four tools that need the owner's approval in the
//! window, once for each run; every vault call goes through the signed per-user broker.
use rightkit_agent_tools::app_contract::{
    AppApproval, AppAvailability, AppContract, AppEffect, AppTool, APP_CONTRACT_SCHEMA_ID,
    APP_CONTRACT_VERSION,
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
    let words = |items: Value, least: u32| json!({ "type": "array", "prefixItems": items, "minItems": least });
    let none = || json!({ "type": "array", "maxItems": 0 });
    let text = |about: &str| json!({ "type": "string", "description": about });
    vec![
        tool(
            "doctor",
            "Report engine version, data directory, contract version and registered methods.",
            none(),
            object(),
            Use::Read,
        ),
        tool(
            "browser.status",
            "Report for each browser whether the RightPass extension can reach the app.",
            none(),
            object(),
            Use::Read,
        ),
        tool(
            "rp status",
            "Report vault lock state, account and item count through the signed broker.",
            none(),
            object(),
            Use::Read,
        ),
        tool(
            "rp lock",
            "Lock the running vault immediately and drop all decrypted keys from memory.",
            none(),
            object(),
            Use::Lock,
        ),
        tool(
            "rp list",
            "List non-secret item summaries (titles, usernames, origins, field names) from the unlocked vault.",
            words(json!([{ "const": "--query" }, text("words to filter by")]), 0),
            object(),
            Use::Read,
        ),
        tool(
            "rp match",
            "Find non-secret vault items matching an exact https origin.",
            words(json!([text("a URL or an https origin")]), 1),
            object(),
            Use::Read,
        ),
        tool(
            "rp generate",
            "Generate a fresh random password using the vault engine's CSPRNG.",
            json!({ "type": "array", "description": "--length <n> and --no-symbols, each at most once" }),
            object(),
            Use::Generate,
        ),
        tool(
            "rp read",
            "Print one field of an item, named by an rp:// reference, after the owner approves it in the window.",
            words(json!([text("rp://collection/item/field")]), 1),
            plain(),
            Use::Secret(AppEffect::Read),
        ),
        tool(
            "rp totp",
            "Print an item's current one-time code after the owner approves it in the window.",
            words(json!([text("collection/item")]), 1),
            plain(),
            Use::Secret(AppEffect::Read),
        ),
        tool(
            "rp run",
            "Run a program with a .env profile's secrets in its environment after the owner approves that program.",
            json!({ "type": "array", "description": "[--env-file <path>] -- <program> [arguments]", "minItems": 2 }),
            plain(),
            Use::Secret(AppEffect::Write),
        ),
        tool(
            "rp inject",
            "Fill a template's secret references after the owner approves them in the window.",
            json!({ "type": "array", "description": "--in <template> [--out <file> [--force]]", "minItems": 2 }),
            plain(),
            Use::Secret(AppEffect::Write),
        ),
    ]
}

/// What a call does, which settles its effect, its approval and whether a repeat is the same call.
enum Use {
    Read,
    Lock,
    Generate,
    /// Uses a stored secret, so the owner approves each run in the window.
    Secret(AppEffect),
}

fn tool(name: &str, summary: &str, input: Value, output: Value, usage: Use) -> AppTool {
    let (effect, approval, idempotent) = match usage {
        Use::Read => (AppEffect::Read, AppApproval::None, true),
        Use::Lock => (AppEffect::Write, AppApproval::None, true),
        Use::Generate => (AppEffect::Read, AppApproval::None, false),
        Use::Secret(effect) => (effect, AppApproval::InApp, false),
    };
    AppTool {
        name: name.to_string(),
        summary: summary.to_string(),
        input_schema: input,
        output_schema: output,
        events_schema: None,
        effect,
        availability: if approval == AppApproval::InApp {
            AppAvailability::Approval
        } else {
            AppAvailability::Engine
        },
        approval,
        // No tool here depends on a paid plan.
        licence: "free".to_string(),
        long_running: false,
        idempotent,
        required_scopes: Vec::new(),
        cancellable: None,
        verification: None,
        schema_revision: None,
    }
}

fn object() -> Value {
    json!({ "type": "object" })
}

fn plain() -> Value {
    json!({ "type": "string" })
}
