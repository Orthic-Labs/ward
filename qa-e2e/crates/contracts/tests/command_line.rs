//! What an `rp` command line means, and what it refuses.
use std::path::PathBuf;

use rightkit_vault_cli::{parse, Invocation};
use rightpass_cli::{SCHEME, WORDS};

fn words(line: &str) -> Vec<String> {
    line.split(' ').map(str::to_string).collect()
}

fn read(line: &str) -> Option<Invocation> {
    parse(&words(line), SCHEME, WORDS)
}

#[test]
fn a_program_keeps_its_own_flags() -> Result<(), Box<dyn std::error::Error>> {
    let parsed = read("run --env-file dev.env -- tool --env-file x -- y");
    let Some(Invocation::Run {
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
        assert!(read(refused).is_none(), "{refused}");
    }
    Ok(())
}

#[test]
fn a_secret_is_named_by_a_reference_and_nothing_else() {
    assert!(read("read rp://Work/Mail/password").is_some());
    assert!(read("totp Work/Mail").is_some());
    for refused in [
        "read Mail",
        "read op://Mail/password",
        "read rp://Mail",
        "totp",
        "inject --out x",
    ] {
        assert!(read(refused).is_none(), "{refused}");
    }
    assert!(read("inject --in a --force").is_none());
    assert!(read("inject --in a --out b --force").is_some());
}
