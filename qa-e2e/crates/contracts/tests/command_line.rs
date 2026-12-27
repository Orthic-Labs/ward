//! The public `ward-cli` grammar is non-disclosing even when a legacy command is well formed.
use rightkit_vault_cli::{parse, Invocation};
use ward_cli::{SCHEME, WORDS};

fn read(line: &str) -> Option<Invocation> {
    let args: Vec<String> = line.split_whitespace().map(str::to_owned).collect();
    parse(&args, SCHEME, WORDS)
}

#[test]
fn public_commands_parse_with_the_expected_shape() -> Result<(), Box<dyn std::error::Error>> {
    assert!(matches!(read("status"), Some(Invocation::Status)));
    assert!(matches!(read("lock"), Some(Invocation::Lock)));
    let Some(Invocation::Generate { options }) = read("generate --length 24 --no-symbols") else {
        return Err("generate did not preserve its options".into());
    };
    assert_eq!(options.length, 24);
    assert!(!options.symbols);
    assert!(matches!(
        read("completions bash"),
        Some(Invocation::Completions { .. })
    ));
    Ok(())
}

#[test]
fn public_grammar_refuses_disclosure_and_invalid_arguments() {
    for refused in [
        "list",
        "list --query fixture",
        "match https://example.test",
        "read ward://fixture/password",
        "totp fixture",
        "run --env-file fixture.env -- fixture --version",
        "inject --in fixture.txt --out result.txt --force",
        "status --extra",
        "lock --extra",
        "generate --length invalid",
        "completions",
    ] {
        assert!(read(refused).is_none(), "{refused}");
    }
}
