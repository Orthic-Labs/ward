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
use std::time::Duration;

use rightkit_daemon::{executable_name, HostExpectation};
use rightkit_password_vault::client::{search_list, ClientOptions, Outcome, Status, VaultClient};
use rightkit_password_vault::search::{Query, MAX_LIMIT};
use rightkit_vault_cli::{
    ask, completions, envfile, inject_failure, owner_failure, parse, Action, Engine, InjectError,
    Invocation, Output, OwnerError, Profile, Reference, Request,
};
use rightpass_cli::{SCHEME, WORDS};
use rightpass_protocol::{app_suite, vault_service, ENGINE_NAME, VAULT_CLI_APP as CLI_APP};

/// A command that did not finish: the outcome to print on stderr. Its exit code is the outcome's.
struct Refusal(Box<Outcome>);

/// A refusal with a fixed code, decided here.
fn refusal(status: Status, code: &str) -> Refusal {
    Refusal(Box::new(local(status, code)))
}

impl From<OwnerError> for Refusal {
    fn from(error: OwnerError) -> Refusal {
        let failure = owner_failure(&error);
        refusal(failure.status, &failure.code)
    }
}

fn main() -> ExitCode {
    let command = arguments().and_then(|args| parse(&args, SCHEME, WORDS));
    let Some(command) = command else {
        return emit(&local(Status::InvalidRequest, "invalid"));
    };
    let done = match command {
        Invocation::Status => return emit(&answer(VaultClient::status)),
        Invocation::Lock => return emit(&answer(VaultClient::lock)),
        Invocation::List { query } => {
            return emit(&filter_list(answer(VaultClient::list), query.as_deref()))
        }
        Invocation::Match { target } => return emit(&answer(|client| client.matches(&target))),
        Invocation::Generate { options } => return emit(&answer(|client| client.generate(options))),
        Invocation::Read { reference } => read(reference),
        Invocation::Run {
            profile,
            program,
            args,
        } => run(profile.as_deref(), &program, &args),
        Invocation::Inject {
            template,
            out,
            overwrite,
        } => inject(&template, out.as_deref(), overwrite),
        Invocation::Completions { shell } => print(completions(shell, CLI_APP, WORDS).as_bytes()),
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
    let expect = HostExpectation::sibling_executable(executable_name(ENGINE_NAME))
        .map_err(|_| failed("host_error"))?;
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
fn broker() -> Result<VaultClient, Refusal> {
    connect().map_err(Refusal)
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
        .map_err(|error| {
            if let InjectError::Template(reason) = &error {
                eprintln!("rp: {reason}");
            }
            match inject_failure(error) {
                Ok(failure) => refusal(failure.status, &failure.code),
                Err(refused) => refused,
            }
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

/// A failure decided here, before any call.
fn local(status: Status, code: &str) -> Outcome {
    Outcome::local(status, code)
}

/// Print the outcome as the single JSON line and return its exit code.
fn emit(outcome: &Outcome) -> ExitCode {
    ExitCode::from(outcome.write_line(&mut io::stdout().lock()))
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
