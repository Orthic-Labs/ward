//! The words of an `rp` command line, read into what to do. No I/O and no vault: the program in `main.rs` acts on them.
use std::path::PathBuf;

use rightkit_password_vault::PasswordOptions;
use rightkit_vault_cli::{Reference, Shell};

/// The scheme of a secret reference: `rp://item/field`.
pub const SCHEME: &str = "rp";

/// One parsed command line.
pub enum Command {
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

/// Parse the words after the program name. `None` for an unknown command, an unknown or repeated flag, or a missing
/// or malformed value.
pub fn parse(args: &[String]) -> Option<Command> {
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
