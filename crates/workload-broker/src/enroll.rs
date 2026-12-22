//! `rp-broker enroll`: the terminal's half of enrolling this machine from the owner's desktop. Four messages cross by copy
//! and paste between this terminal and the desktop's Workloads view; `rightkit_vault_workload::broker::Enrollment` makes
//! and checks every one of them.
use std::io::{BufRead, Read};
use std::path::Path;

use rightkit_vault_workload::broker::{Enrollment, StateDir, MAX_MESSAGE_BYTES, MAX_WRONG_CODES};

use crate::unix_now;

/// One line from standard input, trimmed. An end of input is an error: enrolling needs a person.
fn read_line(prompt: &str) -> Result<String, String> {
    println!("{prompt}");
    let mut line = String::new();
    let read = std::io::stdin()
        .lock()
        .take(MAX_MESSAGE_BYTES)
        .read_line(&mut line)
        .map_err(|e| format!("standard input could not be read: {e}"))?;
    if read == 0 {
        return Err("standard input ended before the enrollment was finished".to_string());
    }
    Ok(line.trim().to_string())
}

/// Asks for the desktop's digits until they match, within the attempt budget.
fn confirm_code(enrollment: &mut Enrollment) -> Result<(), String> {
    for _ in 0..MAX_WRONG_CODES {
        if enrollment.confirm_code(&read_line("Type the six digits RightPass shows:")?) {
            return Ok(());
        }
        println!("Those digits do not match.");
    }
    Err("the digits did not match three times: nothing was enrolled, start again".to_string())
}

pub fn run(dir: &StateDir, key_file: &Path, label: &str) -> Result<(), String> {
    let mut enrollment = Enrollment::start(dir, label)?;
    println!("Paste this request into RightPass (Agents, Workloads, Enroll a machine):");
    println!("{}", enrollment.request());

    let (reveal, code) =
        enrollment.receive_offer(&read_line("Paste the offer RightPass shows:")?)?;
    println!("Paste this reveal into RightPass:");
    println!("{reveal}");
    println!("This machine shows these six digits: {code}");
    println!("RightPass shows six digits too. The owner types the ones above into RightPass.");
    confirm_code(&mut enrollment)?;

    let package = read_line("Paste the enrollment package RightPass produced:")?;
    let enrolled = enrollment.finish(dir, key_file, &package, unix_now())?;
    println!(
        "Enrolled as \"{}\". Credential {} expires at unix time {}. Start the broker with `rp-broker run`.",
        enrolled.label, enrolled.credential, enrolled.expires_at
    );
    Ok(())
}
