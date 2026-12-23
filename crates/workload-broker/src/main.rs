//! `rp-broker`: the RightPass broker for an unattended workload machine (W4-08). It runs under a dedicated, unprivileged
//! operating system user, holds only a key generated on this machine and the credentials the owner chose to share with it,
//! and serves the same agent methods the desktop's local broker serves, to agents on this machine.
//!
//!   rp-broker enroll --state-dir <dir> --label <name> [--key-file <path>]
//!   rp-broker run --state-dir <dir> [--key-file <path>] [--revocation-url <https url>]
//!   rp-broker status --state-dir <dir>
//!   rp-broker apply-revocations --state-dir <dir> [--file <path>]
//!
//! The program is `rightkit_vault_workload::broker::cli::run`; these are RightPass's names and words. See
//! `docs/WORKLOAD_BROKER.md` for the threat model, the per-system setup and the offline behaviour.
use std::process::ExitCode;
use std::sync::Arc;

use rightkit_vault_workload::broker::{cli, EnrollPrompts, Enrolled, Event, Standing};

const PROMPTS: EnrollPrompts<'static> = EnrollPrompts {
    request: "Paste this request into RightPass (Agents, Workloads, Enroll a machine):",
    offer: "Paste the offer RightPass shows:",
    reveal: "Paste this reveal into RightPass:",
    code: "This machine shows these six digits: ",
    compare: "RightPass shows six digits too. The owner types the ones above into RightPass.",
    confirm: "Type the six digits RightPass shows:",
    mismatch: "Those digits do not match.",
    refused: "the digits did not match three times: nothing was enrolled, start again",
    package: "Paste the enrollment package RightPass produced:",
};

fn enrolled(enrolled: &Enrolled) -> String {
    format!(
        "Enrolled as \"{}\". Credential {} expires at unix time {}. Start the broker with `rp-broker run`.",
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

fn main() -> ExitCode {
    let program = cli::Program {
        name: "rp-broker",
        service: rightpass_protocol::vault_service(),
        agent_app: rightpass_protocol::VAULT_AGENT_APP.to_string(),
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
