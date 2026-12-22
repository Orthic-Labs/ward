//! What an `rp` command line means, and what it refuses.
use std::path::PathBuf;

use rightpass_cli::{parse, Command};

fn words(line: &str) -> Vec<String> {
    line.split(' ').map(str::to_string).collect()
}

#[test]
fn a_program_keeps_its_own_flags() -> Result<(), Box<dyn std::error::Error>> {
    let parsed = parse(&words("run --env-file dev.env -- tool --env-file x -- y"));
    let Some(Command::Run {
        profile,
        program,
        args,
    }) = parsed
    else {
        return Err("not read as a run".into());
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
    Ok(())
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
