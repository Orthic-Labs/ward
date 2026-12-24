//! The app with tester controls attached, on the tester identity. With `--engine` first it is that app's engine.
#![cfg_attr(windows, windows_subsystem = "windows")]

use rightpass::{Builder, StartupExtension};

struct DevEntry;

impl StartupExtension for DevEntry {
    fn attach(&self, builder: Builder) -> Builder {
        builder.plugin(rightkit_control::builder::<tauri::Wry>("rightpass").build())
    }
}

fn main() {
    rightpass_dev::become_dev();
    // `right-ctl qa close` asks what there is to restore; this copy never opens the installed app's data.
    if let Some(answer) = rightkit_qa_host::isolated::restore_answer(std::env::args().skip(1)) {
        println!("{answer}");
        return;
    }
    let mut args = std::env::args().skip(1).peekable();
    if args
        .next_if(|arg| arg == rightpass_dev::ENGINE_ARG)
        .is_some()
    {
        if rightpass_dev::native_record_store_requested() {
            rightpass_engine::run_dev_record_store(args.collect());
        } else {
            rightpass_engine::run(args.collect());
        }
    } else {
        // Held until the app ends: it is the tester's admission, for this launch only.
        let _session = rightkit_qa_host::isolated::admit_or_exit("rightpass-dev");
        rightpass::run(&DevEntry);
    }
}
