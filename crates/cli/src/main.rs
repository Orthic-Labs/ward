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
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::atomic::AtomicBool;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rightkit_daemon::HostExpectation;
use rightkit_password_vault::client::{ClientOptions, Outcome, Status, VaultClient};
use rightkit_password_vault::PasswordOptions;
use rightkit_vault_cli::{
    ask, completions, envfile, plan, render, write_private, Action, Command as Word, Engine,
    EngineError, OwnerError, Profile, Reference, Request, Shell,
};
use rightpass_protocol::{app_suite, vault_service, ENGINE_NAME, VAULT_CLI_APP as CLI_APP};
use serde_json::Value;

/// Printed only if an outcome cannot be serialised, which its field types rule out. It keeps the one-line contract
/// without a panic. Its exit code is transport_failure (15).
const FALLBACK_LINE: &str =
    r#"{"version":1,"request_id":"0","status":"transport_failure","error_code":"host_error"}"#;

/// One parsed command line.
enum Command {
    Status,
    Lock,
    List {
        query: Option<String>,
    },
    Match {
        target: String,
    },
    Generate {
        options: PasswordOptions,
    },
    /// Print one field (`rp totp` is the field `totp`).
    Read {
        reference: Reference,
    },
    /// Run a program with a profile's settings in its environment.
    Run {
        profile: Option<PathBuf>,
        program: String,
        args: Vec<String>,
    },
    /// Fill a template.
    Inject {
        template: PathBuf,
        out: Option<PathBuf>,
        overwrite: bool,
    },
    Completions {
        shell: Shell,
    },
}

/// The scheme of a secret reference: `rp://item/field`.
const SCHEME: &str = "rp";
/// The largest template or profile read.
const MAX_FILE_BYTES: u64 = 1024 * 1024;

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

/// Why a command that uses secrets did not finish: a status of the output contract and a fixed code.
struct Refusal(Status, &'static str);

const INVALID: Refusal = Refusal(Status::InvalidRequest, "invalid");

impl From<OwnerError> for Refusal {
    fn from(error: OwnerError) -> Refusal {
        match error {
            OwnerError::Engine(error) => by_code(&error.code),
            OwnerError::Denied => Refusal(Status::Denied, "denied"),
            OwnerError::Expired => Refusal(Status::Expired, "expired"),
            OwnerError::Cancelled => Refusal(Status::Expired, "cancelled"),
            OwnerError::ProgramNotFound => Refusal(Status::InvalidRequest, "program_not_found"),
            OwnerError::Spawn(_) => Refusal(Status::InvalidRequest, "program_not_started"),
            _ => Refusal(Status::TransportFailure, "host_error"),
        }
    }
}

/// The client's fixed codes, back with their status ([`Broker`] passes the code alone).
fn by_code(code: &str) -> Refusal {
    const KNOWN: &[(Status, &str)] = &[
        (Status::Denied, "forbidden"),
        (Status::Denied, "not_allowed"),
        (Status::Denied, "unauthenticated"),
        (Status::Denied, "rate_limited"),
        (Status::Unavailable, "locked"),
        (Status::Unavailable, "no_vault"),
        (Status::Unavailable, "service_unavailable"),
        (Status::Unavailable, "busy"),
        (Status::InvalidRequest, "invalid"),
        (Status::InvalidRequest, "not_found"),
        (Status::InvalidRequest, "ambiguous"),
        (Status::TransportFailure, "host_identity"),
        (Status::TransportFailure, "timeout"),
        (Status::TransportFailure, "connection_closed"),
    ];
    KNOWN.iter().find(|(_, known)| *known == code).map_or(
        Refusal(Status::TransportFailure, "host_error"),
        |(status, code)| Refusal(*status, code),
    )
}

/// The owner's calls over the verified connection to the engine.
struct Broker(VaultClient);

impl Engine for Broker {
    fn call(&self, method: &str, params: Value) -> Result<Value, EngineError> {
        self.0
            .owner_call(method, params)
            .map_err(|(_, code)| EngineError {
                code: code.to_string(),
            })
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
        Err(Refusal(status, code)) => {
            let outcome = local(status, code);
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

fn broker() -> Result<Broker, Refusal> {
    match connect() {
        Ok(client) => Ok(Broker(client)),
        Err(outcome) => Err(by_code(outcome.error_code.as_deref().unwrap_or_default())),
    }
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
        .ok_or(Refusal(Status::TransportFailure, "host_error"))?;
    print(value.as_bytes()).and_then(|_| print(b"\n"))
}

fn run(profile: Option<&Path>, program: &str, args: &[String]) -> Result<ExitCode, Refusal> {
    let profile = match profile {
        None => Profile::default(),
        Some(path) => envfile::parse(&text_of(path)?, SCHEME).map_err(|error| {
            eprintln!("rp: {error}");
            INVALID
        })?,
    };
    let engine = broker()?;
    waiting();
    let code = rightkit_vault_cli::run(&engine, profile, program, args, &CANCEL, &pause)?;
    // Windows exit codes are 32 bits; what does not fit is still a failure.
    Ok(ExitCode::from(u8::try_from(code).unwrap_or(1)))
}

fn inject(template: &Path, out: Option<&Path>, overwrite: bool) -> Result<ExitCode, Refusal> {
    let text = text_of(template)?;
    let refuse = |error| {
        eprintln!("rp: {error}");
        INVALID
    };
    let refs = plan(&text, SCHEME).map_err(refuse)?;
    // Before the owner is asked, so an approval is not spent on a file that cannot be written.
    if out.is_some_and(|path| !overwrite && path.exists()) {
        return Err(Refusal(Status::InvalidRequest, "file_exists"));
    }
    let values = if refs.is_empty() {
        Vec::new()
    } else {
        let engine = broker()?;
        waiting();
        let request = Request {
            action: Action::Inject,
            refs: refs.clone(),
            program: None,
            args: Vec::new(),
        };
        ask(&engine, request, &CANCEL, &pause)?
    };
    let filled = render(&text, SCHEME, &refs, &values).map_err(refuse)?;
    match out {
        None => print(filled.as_bytes()),
        Some(path) => write_private(path, filled.as_bytes(), overwrite)
            .map(|()| ExitCode::SUCCESS)
            .map_err(|_| Refusal(Status::InvalidRequest, "file_not_written")),
    }
}

fn text_of(path: &Path) -> Result<String, Refusal> {
    let unreadable = || Refusal(Status::InvalidRequest, "file_not_read");
    let mut text = String::new();
    std::fs::File::open(path)
        .map_err(|_| unreadable())?
        .take(MAX_FILE_BYTES + 1)
        .read_to_string(&mut text)
        .map_err(|_| unreadable())?;
    if u64::try_from(text.len()).map_or(true, |length| length > MAX_FILE_BYTES) {
        return Err(unreadable());
    }
    Ok(text)
}

fn print(bytes: &[u8]) -> Result<ExitCode, Refusal> {
    let mut out = io::stdout().lock();
    out.write_all(bytes)
        .and_then(|()| out.flush())
        .map(|()| ExitCode::SUCCESS)
        .map_err(|_| Refusal(Status::TransportFailure, "host_error"))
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

/// Parse the words after the program name. `None` for an unknown command, an unknown or repeated flag, or a missing
/// or malformed value.
fn parse(args: &[String]) -> Option<Command> {
    let (name, rest) = args.split_first()?;
    match name.as_str() {
        "status" => rest.is_empty().then_some(Command::Status),
        "lock" => rest.is_empty().then_some(Command::Lock),
        "list" => parse_list(rest),
        "match" => parse_match(rest),
        "generate" => parse_generate(rest),
        "read" => match rest {
            [reference] => Some(Command::Read {
                reference: Reference::parse(reference, SCHEME).ok()?,
            }),
            _ => None,
        },
        "totp" => match rest {
            [item] => Some(Command::Read {
                reference: Reference::parse(&format!("{SCHEME}://{item}/totp"), SCHEME).ok()?,
            }),
            _ => None,
        },
        "run" => parse_run(rest),
        "inject" => parse_inject(rest),
        "completions" => match rest {
            [shell] => Some(Command::Completions {
                shell: parse_shell(shell)?,
            }),
            _ => None,
        },
        _ => None,
    }
}

fn parse_list(rest: &[String]) -> Option<Command> {
    let mut query: Option<String> = None;
    let mut iter = rest.iter();
    while let Some(arg) = iter.next() {
        if let Some(value) = arg.strip_prefix("--query=") {
            set_once(&mut query, value.to_string())?;
        } else if arg == "--query" {
            set_once(&mut query, iter.next()?.clone())?;
        } else {
            return None;
        }
    }
    Some(Command::List { query })
}

fn parse_match(rest: &[String]) -> Option<Command> {
    match rest {
        [target] if !target.starts_with('-') => Some(Command::Match {
            target: target.clone(),
        }),
        _ => None,
    }
}

fn parse_generate(rest: &[String]) -> Option<Command> {
    let mut length: Option<usize> = None;
    let mut no_symbols = false;
    let mut iter = rest.iter();
    while let Some(arg) = iter.next() {
        if let Some(value) = arg.strip_prefix("--length=") {
            set_once(&mut length, parse_length(value)?)?;
        } else if arg == "--length" {
            set_once(&mut length, parse_length(iter.next()?)?)?;
        } else if arg == "--no-symbols" && !no_symbols {
            no_symbols = true;
        } else {
            return None;
        }
    }
    let mut options = PasswordOptions::default();
    if let Some(length) = length {
        options.length = length;
    }
    options.symbols = !no_symbols;
    Some(Command::Generate { options })
}

/// Everything after `--` is the program's own.
fn parse_run(rest: &[String]) -> Option<Command> {
    let split = rest.iter().position(|arg| arg == "--")?;
    let (flags, rest) = rest.split_at(split);
    let (program, args) = rest.get(1..)?.split_first()?;
    let profile = match flags {
        [] => None,
        [flag, path] if flag == "--env-file" => Some(PathBuf::from(path)),
        _ => return None,
    };
    Some(Command::Run {
        profile,
        program: program.clone(),
        args: args.to_vec(),
    })
}

fn parse_inject(rest: &[String]) -> Option<Command> {
    let mut template: Option<PathBuf> = None;
    let mut out: Option<PathBuf> = None;
    let mut overwrite = false;
    let mut iter = rest.iter();
    while let Some(arg) = iter.next() {
        match arg.as_str() {
            "--in" => set_once(&mut template, PathBuf::from(iter.next()?))?,
            "--out" => set_once(&mut out, PathBuf::from(iter.next()?))?,
            "--force" if !overwrite => overwrite = true,
            _ => return None,
        }
    }
    // `--force` says something about a file, so it needs one.
    if overwrite && out.is_none() {
        return None;
    }
    Some(Command::Inject {
        template: template?,
        out,
        overwrite,
    })
}

fn parse_shell(name: &str) -> Option<Shell> {
    match name {
        "bash" => Some(Shell::Bash),
        "zsh" => Some(Shell::Zsh),
        "fish" => Some(Shell::Fish),
        "powershell" => Some(Shell::PowerShell),
        _ => None,
    }
}

fn parse_length(text: &str) -> Option<usize> {
    text.parse().ok()
}

/// Store a flag's value, refusing a second occurrence.
fn set_once<T>(slot: &mut Option<T>, value: T) -> Option<()> {
    if slot.is_some() {
        return None;
    }
    *slot = Some(value);
    Some(())
}

/// `vault.list` takes no parameters, so `--query` filters its items here. The match is case-insensitive over the
/// item's title, username, collection and origins: metadata, never a secret field. Only a successful list is filtered.
fn filter_list(mut outcome: Outcome, query: Option<&str>) -> Outcome {
    let (Some(needle), Status::Ok) = (query, outcome.status) else {
        return outcome;
    };
    let needle = needle.to_lowercase();
    if let Some(Value::Array(items)) = outcome.result.as_mut().and_then(|r| r.get_mut("items")) {
        items.retain(|item| matches_query(item, &needle));
    }
    outcome
}

/// `needle` is already lower case.
fn matches_query(item: &Value, needle: &str) -> bool {
    let text_hit = |key: &str| {
        item.get(key)
            .and_then(Value::as_str)
            .is_some_and(|text| text.to_lowercase().contains(needle))
    };
    let origin_hit = item
        .get("origins")
        .and_then(Value::as_array)
        .is_some_and(|origins| {
            origins
                .iter()
                .filter_map(Value::as_str)
                .any(|origin| origin.to_lowercase().contains(needle))
        });
    text_hit("title") || text_hit("username") || text_hit("collection") || origin_hit
}

#[cfg(test)]
mod tests {
    use super::*;

    fn words(line: &str) -> Vec<String> {
        line.split(' ').map(str::to_string).collect()
    }

    #[test]
    fn a_program_keeps_its_own_flags() {
        let parsed = parse(&words("run --env-file dev.env -- tool --env-file x -- y"));
        let Some(Command::Run {
            profile,
            program,
            args,
        }) = parsed
        else {
            unreachable!("a run");
        };
        assert_eq!(profile, Some(PathBuf::from("dev.env")));
        assert_eq!(program, "tool");
        assert_eq!(args, words("--env-file x -- y"));
        for refused in [
            "run tool",
            "run --",
            "run --env-file -- tool",
            "run --keep x -- tool",
        ] {
            assert!(parse(&words(refused)).is_none(), "{refused}");
        }
    }

    #[test]
    fn a_secret_is_named_by_a_reference_and_nothing_else() {
        assert!(parse(&words("read rp://Work/Mail/password")).is_some());
        assert!(parse(&words("totp Work/Mail")).is_some());
        for refused in [
            "read Mail",
            "read op://Mail/password",
            "read rp://Mail",
            "totp",
            "inject --out x",
        ] {
            assert!(parse(&words(refused)).is_none(), "{refused}");
        }
        assert!(parse(&words("inject --in a --force")).is_none());
        assert!(parse(&words("inject --in a --out b --force")).is_some());
    }
}
