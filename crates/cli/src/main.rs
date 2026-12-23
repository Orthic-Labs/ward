//! `rp`: the RightPass command line. A thin client of the vault broker that `rightpass-engine` hosts.
//!
//!   rp status
//!   rp lock
//!   rp list [--query Q]
//!   rp match <url-or-origin>
//!   rp generate [--length N] [--no-symbols]
//!   rp read <rp://[collection/]item/field>
//!   rp totp <item> | rp totp <collection>/<item>
//!   rp run [--env-file <path>] -- <program> [args...]
//!   rp inject --in <path> [--out <path> [--force]]
//!   rp completions <bash|zsh|fish|powershell>
//!
//! The first five print exactly one JSON object on stdout, the CLI output contract of `04_Agent_Access.md` section 6
//! (`rightkit_password_vault::client::Outcome`), and exit with that outcome's code: ok 0, approval_required 10,
//! denied 11, unavailable 12, expired 13, invalid_request 14, transport_failure 15.
//!
//! `read`, `totp`, `run` and `inject` use stored secrets, and each run waits until the owner approves it in the RightPass
//! window. Their stdout is the value, the filled text or the program's own output; a failure is the same JSON object on
//! stderr with the same exit codes. `run` exits with the program's code.
//!
//! Only the broker's CLI methods are reachable: there is no unlock, save or delete, and no secret without that approval.
use std::io::{self, Write};
use std::path::Path;
use std::process::ExitCode;
use std::sync::atomic::AtomicBool;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rightkit_daemon::HostExpectation;
use rightkit_password_vault::client::{search_list, ClientOptions, Outcome, Status, VaultClient};
use rightkit_password_vault::search::{Query, MAX_LIMIT};
use rightkit_vault_cli::{
    ask, completions, envfile, Action, Command as Word, Engine, EngineError, InjectError, Output,
    OwnerError, Profile, Reference, Request,
};
use rightpass_cli::{parse, Command, SCHEME};
use rightpass_protocol::{app_suite, vault_service, ENGINE_NAME, VAULT_CLI_APP as CLI_APP};
use serde_json::Value;

/// Printed only if an outcome cannot be serialised, which its field types rule out. It keeps the one-line contract
/// without a panic. Its exit code is transport_failure (15).
const FALLBACK_LINE: &str =
    r#"{"version":1,"request_id":"0","status":"transport_failure","error_code":"host_error"}"#;

/// The commands, for shell completions.
const WORDS: &[Word] = &[
    Word {
        name: "status",
        summary: "Whether the vault is unlocked",
    },
    Word {
        name: "lock",
        summary: "Lock the vault now",
    },
    Word {
        name: "list",
        summary: "List items without their secrets",
    },
    Word {
        name: "match",
        summary: "Items that fill on a site",
    },
    Word {
        name: "generate",
        summary: "Make a new password",
    },
    Word {
        name: "read",
        summary: "Print one field, once approved",
    },
    Word {
        name: "totp",
        summary: "Print a one-time code, once approved",
    },
    Word {
        name: "run",
        summary: "Run a program with secrets in its environment",
    },
    Word {
        name: "inject",
        summary: "Fill a template with secrets",
    },
    Word {
        name: "completions",
        summary: "Print a shell completion script",
    },
];

/// A command that did not finish: the outcome to print on stderr. Its exit code is the outcome's.
struct Refusal(Box<Outcome>);

/// A refusal with a fixed code, decided here.
fn refusal(status: Status, code: &str) -> Refusal {
    Refusal(Box::new(local(status, code)))
}

/// The owner's calls over the verified connection to the engine.
struct Broker(VaultClient);

impl Engine for Broker {
    fn call(&self, method: &str, params: Value) -> Result<Value, EngineError> {
        self.0
            .owner_call(method, params)
            .map_err(|(status, code)| EngineError {
                code: code.to_owned(),
                exit_code: status.exit_code(),
            })
    }
}

impl From<OwnerError> for Refusal {
    fn from(error: OwnerError) -> Refusal {
        match error {
            OwnerError::Engine(error) => refusal(
                Status::from_exit_code(error.exit_code).unwrap_or(Status::TransportFailure),
                &error.code,
            ),
            OwnerError::Denied => refusal(Status::Denied, "denied"),
            OwnerError::Expired => refusal(Status::Expired, "expired"),
            OwnerError::Cancelled => refusal(Status::Expired, "cancelled"),
            OwnerError::ProgramNotFound => refusal(Status::InvalidRequest, "program_not_found"),
            OwnerError::Spawn(_) => refusal(Status::InvalidRequest, "program_not_started"),
            _ => refusal(Status::TransportFailure, "host_error"),
        }
    }
}

fn main() -> ExitCode {
    let Some(command) = arguments().as_deref().and_then(parse) else {
        return emit(&local(Status::InvalidRequest, "invalid"));
    };
    let done = match command {
        Command::Status => return emit(&answer(VaultClient::status)),
        Command::Lock => return emit(&answer(VaultClient::lock)),
        Command::List { query } => {
            return emit(&filter_list(answer(VaultClient::list), query.as_deref()))
        }
        Command::Match { target } => return emit(&answer(|client| client.matches(&target))),
        Command::Generate { options } => return emit(&answer(|client| client.generate(options))),
        Command::Read { reference } => read(reference),
        Command::Run {
            profile,
            program,
            args,
        } => run(profile.as_deref(), &program, &args),
        Command::Inject {
            template,
            out,
            overwrite,
        } => inject(&template, out.as_deref(), overwrite),
        Command::Completions { shell } => print(completions(shell, CLI_APP, WORDS).as_bytes()),
    };
    match done {
        Ok(code) => code,
        Err(Refusal(outcome)) => {
            if let Some(line) = outcome.to_json() {
                eprintln!("{line}");
            }
            ExitCode::from(outcome.exit_code())
        }
    }
}

/// Reach the engine installed beside `rp`. The OS must identify that executable before any byte is sent.
fn connect() -> Result<VaultClient, Box<Outcome>> {
    let failed = |code| Box::new(local(Status::TransportFailure, code));
    let suite = app_suite().map_err(|_| failed("suite_unresolved"))?;
    let expect =
        HostExpectation::sibling_executable(engine_file()).map_err(|_| failed("host_error"))?;
    VaultClient::connect(&ClientOptions::new(&vault_service(), CLI_APP, expect).suite(suite))
}

/// One call, as the outcome to print.
fn answer(call: impl FnOnce(&VaultClient) -> Outcome) -> Outcome {
    match connect() {
        Ok(client) => call(&client),
        Err(outcome) => *outcome,
    }
}

/// The owner's engine for one command. A failed connection is refused with the outcome it carries.
fn broker() -> Result<Broker, Refusal> {
    connect().map(Broker).map_err(Refusal)
}

fn waiting() {
    eprintln!("Waiting for approval in RightPass.");
}

/// Nothing sets it: Ctrl-C ends `rp`, and the engine drops a request nobody asks after.
static CANCEL: AtomicBool = AtomicBool::new(false);

/// The wait between two questions to the engine: `ask` names the condition (the owner's answer) and the deadline.
fn pause(time: Duration) {
    let (_open, closed) = std::sync::mpsc::channel::<()>();
    let _elapsed = closed.recv_timeout(time).is_err();
}

fn read(reference: Reference) -> Result<ExitCode, Refusal> {
    let engine = broker()?;
    waiting();
    let request = Request {
        action: Action::Read,
        refs: vec![reference],
        program: None,
        args: Vec::new(),
    };
    let values = ask(&engine, request, &CANCEL, &pause)?;
    let value = values
        .first()
        .ok_or_else(|| refusal(Status::TransportFailure, "host_error"))?;
    print(value.as_bytes()).and_then(|_| print(b"\n"))
}

fn run(profile: Option<&Path>, program: &str, args: &[String]) -> Result<ExitCode, Refusal> {
    let profile = match profile {
        None => Profile::default(),
        Some(path) => envfile::parse(&text_of(path)?, SCHEME).map_err(|error| {
            eprintln!("rp: {error}");
            refusal(Status::InvalidRequest, "invalid")
        })?,
    };
    let engine = broker()?;
    waiting();
    let code = rightkit_vault_cli::run(&engine, profile, program, args, &CANCEL, &pause)?;
    // Windows exit codes are 32 bits; what does not fit is still a failure.
    Ok(ExitCode::from(u8::try_from(code).unwrap_or(1)))
}

fn inject(template: &Path, out: Option<&Path>, overwrite: bool) -> Result<ExitCode, Refusal> {
    let output = match out {
        None => Output::Stdout,
        Some(path) => Output::File { path, overwrite },
    };
    // Connects only when the template has a reference, and after the output check, as `run` does before its owner.
    let connect = || -> Result<Box<dyn Engine>, Refusal> {
        let engine: Box<dyn Engine> = Box::new(broker()?);
        waiting();
        Ok(engine)
    };
    let filled = rightkit_vault_cli::inject(template, SCHEME, output, connect, &CANCEL, &pause)
        .map_err(|error| match error {
            InjectError::Unreadable => refusal(Status::InvalidRequest, "file_not_read"),
            InjectError::Template(error) => {
                eprintln!("rp: {error}");
                refusal(Status::InvalidRequest, "invalid")
            }
            InjectError::FileExists => refusal(Status::InvalidRequest, "file_exists"),
            InjectError::NotWritten => refusal(Status::InvalidRequest, "file_not_written"),
            InjectError::Connect(failure) => failure,
            InjectError::Owner(error) => error.into(),
        })?;
    match filled {
        Some(text) => print(text.as_bytes()),
        None => Ok(ExitCode::SUCCESS),
    }
}

/// The text of a profile, at most the library's size limit.
fn text_of(path: &Path) -> Result<String, Refusal> {
    rightkit_vault_cli::read_text(path)
        .map_err(|_| refusal(Status::InvalidRequest, "file_not_read"))
}

fn print(bytes: &[u8]) -> Result<ExitCode, Refusal> {
    let mut out = io::stdout().lock();
    out.write_all(bytes)
        .and_then(|()| out.flush())
        .map(|()| ExitCode::SUCCESS)
        .map_err(|_| refusal(Status::TransportFailure, "host_error"))
}

/// The process arguments after the program name. `None` if any is not valid Unicode.
fn arguments() -> Option<Vec<String>> {
    std::env::args_os()
        .skip(1)
        .map(|arg| arg.into_string().ok())
        .collect()
}

/// The engine's file name: the protocol's `ENGINE_NAME`, with the Windows executable suffix on Windows.
fn engine_file() -> String {
    if cfg!(windows) {
        format!("{ENGINE_NAME}.exe")
    } else {
        ENGINE_NAME.to_string()
    }
}

/// A failure decided here, before any call. Its request id is local, for correlating log lines only.
fn local(status: Status, code: &str) -> Outcome {
    Outcome::failure(local_request_id(), status, code)
}

fn local_request_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    format!("{nanos:x}-{:x}", std::process::id())
}

/// Print the outcome as the single JSON line and return its exit code. A write failure means the caller never saw
/// the answer, so it is a transport failure.
fn emit(outcome: &Outcome) -> ExitCode {
    let (line, code) = match outcome.to_json() {
        Some(line) => (line, outcome.exit_code()),
        None => (
            FALLBACK_LINE.to_string(),
            Status::TransportFailure.exit_code(),
        ),
    };
    let mut out = io::stdout().lock();
    let written = writeln!(out, "{line}").and_then(|()| out.flush());
    match written {
        Ok(()) => ExitCode::from(code),
        Err(_) => ExitCode::from(Status::TransportFailure.exit_code()),
    }
}

/// `vault.list` takes no parameters, so `--query` searches its items here, with the shared search over each item's
/// non-secret view. Only a successful list is searched.
fn filter_list(outcome: Outcome, query: Option<&str>) -> Outcome {
    match (query, outcome.status) {
        (Some(text), Status::Ok) => {
            let query = Query {
                text: text.to_owned(),
                limit: MAX_LIMIT,
                ..Query::default()
            };
            search_list(outcome, &query)
        }
        _ => outcome,
    }
}
