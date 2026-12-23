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
            doctor(),
            ToolUse::Read,
        ),
        AppTool::for_use(
            "browser.status",
            "Report for each browser whether the RightPass extension can reach the app.",
            none(),
            browsers(),
            ToolUse::Read,
        ),
        AppTool::for_use(
            "rp status",
            "Report through the signed broker whether a vault exists and is unlocked, its account and its device unlock.",
            none(),
            outcome(vault_status()),
            ToolUse::Read,
        ),
        AppTool::for_use(
            "rp lock",
            "Lock the running vault immediately and drop all decrypted keys from memory.",
            none(),
            outcome(vault_status()),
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
            outcome(items()),
            ToolUse::Read,
        ),
        AppTool::for_use(
            "rp match",
            "Find non-secret vault items matching an exact https origin.",
            one("a URL or an https origin"),
            outcome(items()),
            ToolUse::Read,
        ),
        AppTool::for_use(
            "rp generate",
            "Generate a fresh random password using the vault engine's CSPRNG.",
            json!({ "type": "array", "description": "--length <n> and --no-symbols, each at most once", "maxItems": 3 }),
            outcome(generated()),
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

/// An object whose `required` members are always there.
fn object(properties: Value, required: &[&str]) -> Value {
    json!({ "type": "object", "properties": properties, "required": required })
}

/// The line `rp` prints for a command that prints no secret of the vault: `result` when it is ok, `error_code` when not.
fn outcome(result: Value) -> Value {
    object(
        json!({
            "version": { "type": "integer" },
            "request_id": { "type": "string" },
            "status": { "enum": [
                "ok", "approval_required", "denied", "unavailable", "expired", "invalid_request", "transport_failure",
            ] },
            "error_code": { "type": "string" },
            "result": result,
        }),
        &["version", "request_id", "status"],
    )
}

fn doctor() -> Value {
    object(
        json!({
            "ok": { "type": "boolean" },
            "engine": { "type": "string" },
            "identity": { "type": "string" },
            "version": { "type": "string" },
            "contract_version": { "type": "integer" },
            "app_data": { "type": "string" },
            "dry_run": { "type": "boolean" },
            "methods": strings(),
        }),
        &[
            "ok",
            "engine",
            "identity",
            "version",
            "contract_version",
            "app_data",
            "dry_run",
            "methods",
        ],
    )
}

fn browsers() -> Value {
    let browser = object(
        json!({ "browser": { "type": "string" }, "state": { "type": "string" } }),
        &["browser", "state"],
    );
    object(
        json!({ "browsers": { "type": "array", "items": browser } }),
        &["browsers"],
    )
}

fn vault_status() -> Value {
    let device = object(
        json!({
            "state": { "type": "string" },
            "mechanism": { "type": "string" },
            "less_protected": { "type": "boolean" },
        }),
        &["state", "mechanism", "less_protected"],
    );
    object(
        json!({
            "exists": { "type": "boolean" },
            "unlocked": { "type": "boolean" },
            "has_secret_key": { "type": "boolean" },
            "device_unlock": device,
            "account": { "type": "string" },
        }),
        &["exists", "unlocked", "has_secret_key", "device_unlock"],
    )
}

fn items() -> Value {
    let codes = object(
        json!({ "totp": { "type": "boolean" }, "hotp": { "type": "boolean" }, "recovery": { "type": "boolean" } }),
        &["totp", "hotp", "recovery"],
    );
    let item = object(
        json!({
            "id": { "type": "string" },
            "collection": { "type": "string" },
            "kind": { "type": "string" },
            "title": { "type": "string" },
            "username": { "type": ["string", "null"] },
            "origins": strings(),
            "fields": { "type": "object", "additionalProperties": { "type": "string" } },
            "secret_fields": strings(),
            "hidden_fields": strings(),
            "codes": codes,
            "revision": { "type": "integer" },
            "updated_at": { "type": "integer" },
            "meta": { "type": "object" },
        }),
        &[
            "id",
            "collection",
            "kind",
            "title",
            "username",
            "origins",
            "fields",
            "secret_fields",
            "hidden_fields",
            "codes",
            "revision",
            "updated_at",
            "meta",
        ],
    );
    object(
        json!({ "items": { "type": "array", "items": item } }),
        &["items"],
    )
}

fn generated() -> Value {
    object(
        json!({ "value": { "type": "string" }, "entropy_bits": { "type": "number" } }),
        &["value", "entropy_bits"],
    )
}

fn strings() -> Value {
    json!({ "type": "array", "items": { "type": "string" } })
}

fn plain() -> Value {
    json!({ "type": "string" })
}
