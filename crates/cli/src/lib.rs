//! What `ward-cli` offers: its reference scheme and its commands. The grammar that reads them is
//! `rightkit_vault_cli::parse`; the program in `main.rs` acts on what it returns.
use rightkit_vault_cli::Command;

/// The scheme of a secret reference: `ward://item/field`.
pub const SCHEME: &str = "ward";

/// The commands, in the order shell completions list them. Any other word is refused.
pub const WORDS: &[Command] = &[
    Command {
        name: "status",
        summary: "Whether the vault is unlocked",
    },
    Command {
        name: "lock",
        summary: "Lock the vault now",
    },
    Command {
        name: "generate",
        summary: "Make a new password",
    },
    Command {
        name: "completions",
        summary: "Print a shell completion script",
    },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_public_cli_advertises_only_non_disclosing_commands() {
        let words: Vec<&str> = WORDS.iter().map(|command| command.name).collect();
        assert_eq!(words, ["status", "lock", "generate", "completions"]);
        for argv in [
            &["list"][..],
            &["match", "https://demo.example"],
            &["read", "ward://fixture/password"],
            &["totp", "fixture"],
            &["run", "--", "fixture"],
            &["inject", "--in", "fixture.txt"],
        ] {
            let argv: Vec<String> = argv.iter().map(|word| (*word).to_owned()).collect();
            assert!(rightkit_vault_cli::parse(&argv, SCHEME, WORDS).is_none());
        }
    }
}
