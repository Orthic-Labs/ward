//! What `rp` offers: its reference scheme and its commands. The grammar that reads them is
//! `rightkit_vault_cli::parse`; the program in `main.rs` acts on what it returns.
use rightkit_vault_cli::Command;

/// The scheme of a secret reference: `rp://item/field`.
pub const SCHEME: &str = "rp";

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
        name: "list",
        summary: "List items without their secrets",
    },
    Command {
        name: "match",
        summary: "Items that fill on a site",
    },
    Command {
        name: "generate",
        summary: "Make a new password",
    },
    Command {
        name: "read",
        summary: "Print one field, once approved",
    },
    Command {
        name: "totp",
        summary: "Print a one-time code, once approved",
    },
    Command {
        name: "run",
        summary: "Run a program with secrets in its environment",
    },
    Command {
        name: "inject",
        summary: "Fill a template with secrets",
    },
    Command {
        name: "completions",
        summary: "Print a shell completion script",
    },
];
