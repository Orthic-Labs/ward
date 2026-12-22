//! `rp-broker`: the RightPass broker for an unattended workload machine (W4-08). It runs under a dedicated, unprivileged
//! operating system user, holds only a key generated on this machine and the credentials the owner chose to share with it,
//! and serves the same agent methods the desktop's local broker serves, to agents on this machine.
//!
//!   rp-broker enroll --state-dir <dir> --label <name> [--key-file <path>]
//!   rp-broker run --state-dir <dir> [--key-file <path>] [--revocation-url <https url>]
//!   rp-broker status --state-dir <dir>
//!   rp-broker apply-revocations --state-dir <dir> [--file <path>]
//!
//! The environment is never read: every setting is an argument, so a unit file or a service definition is the whole
//! configuration. See `docs/WORKLOAD_BROKER.md` for the threat model, the per-system setup and the offline behaviour.
use std::collections::BTreeMap;
use std::io::Read;
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use rightkit_vault_workload::broker::{self, Event, Failure, Options, Source, StateDir, Verdict};
use rightkit_vault_workload::signed::MAX_DOCUMENT_BYTES;

mod enroll;

const USAGE: &str = "usage: rp-broker enroll --state-dir <dir> --label <name> [--key-file <path>]\n       rp-broker run --state-dir <dir> [--key-file <path>] [--revocation-url <https url>]\n       rp-broker status --state-dir <dir>\n       rp-broker apply-revocations --state-dir <dir> [--file <path>]";

fn unix_now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// `--name value` pairs, each name allowed and given once.
fn flags(rest: &[String], allowed: &[&str]) -> Result<BTreeMap<String, String>, String> {
    let mut out = BTreeMap::new();
    let mut items = rest.iter();
    while let Some(name) = items.next() {
        let key = name.strip_prefix("--").ok_or(USAGE)?;
        if !allowed.contains(&key) {
            return Err(USAGE.to_string());
        }
        let value = items.next().ok_or(USAGE)?;
        if out.insert(key.to_string(), value.clone()).is_some() {
            return Err(USAGE.to_string());
        }
    }
    Ok(out)
}

fn required(map: &BTreeMap<String, String>, name: &str) -> Result<String, String> {
    map.get(name)
        .cloned()
        .ok_or_else(|| format!("--{name} is required\n{USAGE}"))
}

fn key_file(map: &BTreeMap<String, String>, dir: &StateDir) -> PathBuf {
    match map.get("key-file") {
        Some(path) => PathBuf::from(path),
        None => dir.default_key_file(),
    }
}

/// What this machine is enrolled for, from its own files. Reads no secret.
fn status(dir: &StateDir) -> Result<(), String> {
    let standing = broker::standing(dir, unix_now())?;
    let body = &standing.body;
    let verdict = match standing.verdict {
        Verdict::Valid => "valid",
        Verdict::Expired => "expired",
        Verdict::Revoked => "revoked",
    };
    println!("machine: {}", body.label);
    println!("credential: {} ({verdict})", body.id);
    println!(
        "issued at unix time {}, expires at unix time {}",
        body.issued_at, body.expires_at
    );
    println!("offline grace: {} seconds", body.offline_grace_secs);
    match standing.revocation_seq {
        Some(seq) => println!("revocation list held: sequence {seq}"),
        None => println!("revocation list held: none"),
    }
    for principal in &body.principals {
        println!(
            "agent \"{}\": {} service(s), {} standing grant(s), program {}",
            principal.name,
            principal.aliases.len(),
            principal.grants.len(),
            principal.executable
        );
    }
    Ok(())
}

/// Takes a signed revocation list from a file or standard input and keeps it if it verifies and is not older.
fn apply_revocations(dir: &StateDir, file: Option<&String>) -> Result<(), String> {
    let limit = u64::try_from(MAX_DOCUMENT_BYTES).unwrap_or(u64::MAX);
    let mut text = String::new();
    match file {
        Some(path) => {
            let opened =
                std::fs::File::open(path).map_err(|e| format!("{path} could not be read: {e}"))?;
            opened
                .take(limit)
                .read_to_string(&mut text)
                .map_err(|e| format!("{path} could not be read: {e}"))?;
        }
        None => {
            std::io::stdin()
                .lock()
                .take(limit)
                .read_to_string(&mut text)
                .map_err(|e| format!("standard input could not be read: {e}"))?;
        }
    }
    let seq = broker::apply_revocations(dir, &text, unix_now())?;
    println!("revocation list kept: sequence {seq}");
    Ok(())
}

/// One line for each thing the owner of this machine should know. No event carries a secret.
fn tell(event: Event) {
    match event {
        Event::AgentReady { name, principal_id } => {
            println!("agent \"{name}\" runs as principal {principal_id}");
        }
        Event::SignedIn { name, subject } => println!("agent \"{name}\" signed in as {subject}"),
        Event::RenewalFailed { name, reason } => {
            eprintln!("rp-broker: a grant of agent \"{name}\" could not be renewed: {reason}");
        }
        Event::FileLeft { path, reason } => {
            eprintln!(
                "rp-broker: {} could not be removed: {reason}",
                path.display()
            );
        }
    }
}

/// Serves until the process is stopped.
fn serve(
    state: StateDir,
    key_file: PathBuf,
    revocation_url: Option<&String>,
) -> Result<(), Failure> {
    let revocations = match revocation_url {
        None => None,
        Some(url) => Some(Source::new(url).ok_or_else(|| {
            "--revocation-url must be https://host/path, without a port or a query".to_string()
        })?),
    };
    let running = broker::start(Options {
        state,
        key_file,
        revocations,
        service: rightpass_protocol::vault_service(),
        agent_app: rightpass_protocol::VAULT_AGENT_APP.to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        report: Arc::new(tell),
    })?;
    println!(
        "serving credential {} until unix time {}",
        running.credential(),
        running.expires_at()
    );
    loop {
        std::thread::park();
    }
}

fn run() -> Result<(), Failure> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (command, rest) = args
        .split_first()
        .ok_or_else(|| Failure::Retry(USAGE.to_string()))?;
    match command.as_str() {
        "enroll" => {
            let map = flags(rest, &["state-dir", "label", "key-file"])?;
            let dir = StateDir::new(&required(&map, "state-dir")?)?;
            let label = required(&map, "label")?;
            Ok(enroll::run(&dir, &key_file(&map, &dir), &label)?)
        }
        "run" => {
            let map = flags(rest, &["state-dir", "key-file", "revocation-url"])?;
            let dir = StateDir::new(&required(&map, "state-dir")?)?;
            let key_file = key_file(&map, &dir);
            serve(dir, key_file, map.get("revocation-url"))
        }
        "status" => {
            let map = flags(rest, &["state-dir"])?;
            Ok(status(&StateDir::new(&required(&map, "state-dir")?)?)?)
        }
        "apply-revocations" => {
            let map = flags(rest, &["state-dir", "file"])?;
            let dir = StateDir::new(&required(&map, "state-dir")?)?;
            Ok(apply_revocations(&dir, map.get("file"))?)
        }
        _ => Err(Failure::Retry(USAGE.to_string())),
    }
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(Failure::Retry(message)) => {
            eprintln!("rp-broker: {message}");
            ExitCode::from(2)
        }
        // Starting again would not help: the unit file should not restart it (RestartPreventExitStatus=3).
        Err(Failure::Final(message)) => {
            eprintln!("rp-broker: {message}");
            ExitCode::from(3)
        }
    }
}
