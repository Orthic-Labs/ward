//! What `ward-cli` offers: its reference scheme, its commands and where its agents' keys are kept. The grammars that
//! read a command line are `rightkit_vault_cli`'s: `agent::parse` for the agent commands, `parse` for the rest.
use std::ffi::OsString;
use std::path::PathBuf;

use rightkit_vault_cli::agent::AGENT_WORDS;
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
        name: "agent",
        summary: "Register, list or revoke an agent",
    },
    Command {
        name: "request",
        summary: "Ask the owner for a grant",
    },
    Command {
        name: "grant",
        summary: "List, show or revoke grants",
    },
    Command {
        name: "proxy",
        summary: "A local address that adds the credential",
    },
    Command {
        name: "token",
        summary: "A short-lived token from a grant",
    },
    Command {
        name: "run",
        summary: "Run the command a grant pinned",
    },
    Command {
        name: "fill",
        summary: "Fill a field without seeing the value",
    },
    Command {
        name: "log",
        summary: "What the grants were used for",
    },
    Command {
        name: "completions",
        summary: "Print a shell completion script",
    },
];

/// Whether the line is an agent command. Those are read only by the agent grammar, so `run` here is a grant's pinned
/// command and never the owner's `run`.
pub fn is_agent_line(args: &[OsString]) -> bool {
    args.first()
        .and_then(|word| word.to_str())
        .is_some_and(|word| AGENT_WORDS.contains(&word))
}

/// Where each agent's private key is kept, from this system's home. `None` without one.
pub fn agents_dir(var: impl Fn(&str) -> Option<OsString>) -> Option<PathBuf> {
    let set = |name: &str| var(name).map(PathBuf::from).filter(|p| p.is_absolute());
    let base = if cfg!(windows) {
        set("APPDATA")?
    } else if cfg!(target_os = "macos") {
        set("HOME")?.join("Library/Application Support")
    } else {
        set("XDG_CONFIG_HOME").or_else(|| set("HOME").map(|h| h.join(".config")))?
    };
    Some(base.join("ward-cli").join("agents"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn words(line: &[&str]) -> Vec<String> {
        line.iter().map(|word| (*word).to_owned()).collect()
    }

    #[test]
    fn no_command_line_reads_or_lists_a_stored_secret() {
        let offered: Vec<&str> = WORDS.iter().map(|command| command.name).collect();
        for hidden in ["list", "match", "read", "totp", "inject"] {
            assert!(!offered.contains(&hidden), "{hidden}");
        }
        for argv in [
            &["list"][..],
            &["match", "https://demo.example"],
            &["read", "ward://fixture/password"],
            &["totp", "fixture"],
            &["inject", "--in", "fixture.txt"],
        ] {
            assert!(rightkit_vault_cli::parse(&words(argv), SCHEME, WORDS).is_none());
        }
    }

    #[test]
    fn run_is_a_grants_pinned_command_and_never_the_owners_run() {
        for argv in [
            &["run", "--", "fixture"][..],
            &["run", "--env-file", "a", "--", "fixture"],
        ] {
            let os: Vec<OsString> = argv.iter().map(OsString::from).collect();
            assert!(is_agent_line(&os));
            assert!(rightkit_vault_cli::agent::parse(&words(argv)).is_none());
        }
        let granted = words(&["run", "--grant", "gr_1"]);
        assert!(rightkit_vault_cli::agent::parse(&granted).is_some());
    }

    #[test]
    fn keys_go_under_the_users_own_config_and_a_relative_home_is_refused() {
        assert!(agents_dir(|_| None).is_none());
        assert!(agents_dir(|_| Some("relative".into())).is_none());
        let home = if cfg!(windows) {
            r"C:\Users\a"
        } else {
            "/home/a"
        };
        let dir = agents_dir(|name| (name != "XDG_CONFIG_HOME").then(|| home.into()));
        assert!(dir.is_some_and(|d| d.ends_with("ward-cli/agents") && d.starts_with(home)));
    }
}
