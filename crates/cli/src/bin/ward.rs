//! `ward`: the command line under the name an agent types. The same program as `ward-cli`, which the desktop bundle
//! still ships under its own name.
#[path = "../main.rs"]
mod cli;

fn main() -> std::process::ExitCode {
    cli::main()
}
