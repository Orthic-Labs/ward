//! `ward-broker`: the Ward server daemon (the plan's `wardd`) for an unattended machine. It runs under a dedicated,
//! unprivileged operating system user of its own, holds only a key generated on this machine and the credentials the owner
//! chose to share with it, and hands each server program the keys named for it, in memory (Linux).
//!
//!   ward-broker enroll --state-dir <dir> --label <name> [--key-file <path>]
//!   ward-broker run --state-dir <dir> [--key-file <path>] [--revocation-url <https url>]
//!                   [--programs-socket <path>] [--systemd-socket stdin]
//!   ward-broker token --state-dir <dir> --program <name>
//!   ward-broker get --key <name> --token-file <path|-> [--socket <path>]
//!   ward-broker protect-key --state-dir <dir> --out <path> [--key-file <path>]
//!   ward-broker status --state-dir <dir>
//!   ward-broker apply-revocations --state-dir <dir> [--file <path>]
//!
//! The program is `rightkit_vault_workload::broker::cli::run`; these are Ward's names and words. See
//! `docs/WORKLOAD_BROKER.md` for the threat model, the per-system setup and the offline behaviour, and `packaging/linux`
//! for the systemd units.
use std::io::IsTerminal as _;
use std::process::ExitCode;
use std::sync::Arc;

use rightkit_vault_workload::broker::{cli, EnrollPrompts, Enrolled, Event, Standing};

const PROMPTS: EnrollPrompts<'static> = EnrollPrompts {
    request: "Paste this request into Ward (Agents, Workloads, Enroll a machine):",
    offer: "Paste the offer Ward shows:",
    reveal: "Paste this reveal into Ward:",
    code: "This machine shows these six digits: ",
    compare: "Ward shows six digits too. The owner types the ones above into Ward.",
    confirm: "Type the six digits Ward shows:",
    mismatch: "Those digits do not match.",
    refused: "the digits did not match three times: nothing was enrolled, start again",
    package: "Save the enrollment package Ward produced to a file and type @ then its full path:",
};

fn enrolled(enrolled: &Enrolled) -> String {
    format!(
        "Enrolled as \"{}\". Credential {} expires at unix time {}. Start the broker with `ward-broker run`.",
        enrolled.label, enrolled.credential, enrolled.expires_at
    )
}

/// What this machine is enrolled for, from its own files.
fn status(standing: &Standing) -> String {
    let body = &standing.body;
    let mut lines = vec![
        format!("machine: {}", body.label),
        format!("credential: {} ({})", body.id, standing.verdict.as_str()),
        format!(
            "issued at unix time {}, expires at unix time {}",
            body.issued_at, body.expires_at
        ),
        format!("offline grace: {} seconds", body.offline_grace_secs),
        match standing.revocation_seq {
            Some(seq) => format!("revocation list held: sequence {seq}"),
            None => "revocation list held: none".to_string(),
        },
    ];
    for program in &body.programs {
        let keys: Vec<&str> = program.keys.iter().map(|k| k.name.as_str()).collect();
        lines.push(format!(
            "program \"{}\": user {}, unit {}, keys {}",
            program.name,
            program.user,
            program.unit.as_deref().unwrap_or("none"),
            keys.join(", ")
        ));
    }
    for principal in &body.principals {
        lines.push(format!(
            "agent \"{}\": {} service(s), {} standing grant(s), program {}",
            principal.name,
            principal.aliases.len(),
            principal.grants.len(),
            principal.executable
        ));
    }
    lines.join("\n")
}

/// One line for each thing the owner of this machine should know. No event carries a secret.
fn tell(event: Event) {
    match event {
        Event::AgentReady { name, principal_id } => {
            println!("agent \"{name}\" runs as principal {principal_id}");
        }
        // Told once, and the broker keeps only its digest. As a service this program's output is a log, where a token
        // must not go.
        Event::AgentToken { name, token, .. } => {
            if std::io::stdout().is_terminal() {
                println!(
                    "agent \"{name}\" starts with this token, shown only now: {}",
                    token.as_str()
                );
            } else {
                eprintln!("ward-broker: agent \"{name}\" has a new token, not shown here: pair it again at a terminal");
            }
        }
        Event::SignedIn { name, subject } => println!("agent \"{name}\" signed in as {subject}"),
        Event::Delivered { program, key } => println!("program \"{program}\" was given {key}"),
        Event::Refused { uid, reason } => {
            eprintln!("ward-broker: refused user {uid}: {reason}");
        }
        Event::RenewalFailed { name, reason } => {
            eprintln!("ward-broker: a grant of agent \"{name}\" could not be renewed: {reason}");
        }
        Event::FileLeft { path, reason } => {
            eprintln!(
                "ward-broker: {} could not be removed: {reason}",
                path.display()
            );
        }
    }
}

fn main() -> ExitCode {
    let program = cli::Program {
        name: "ward-broker",
        service: ward_protocol::vault_service(),
        agent_app: ward_protocol::VAULT_AGENT_APP.to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        report: Arc::new(tell),
        prompts: PROMPTS,
        enrolled: &enrolled,
        status: &status,
        revocations_kept: &|seq| format!("revocation list kept: sequence {seq}"),
        serving: &|credential, expires_at| {
            format!("serving credential {credential} until unix time {expires_at}")
        },
    };
    cli::run(program, std::env::args_os().skip(1))
}
