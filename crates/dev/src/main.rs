//! The app with tester controls attached, on the tester identity. With `--engine` first it is that app's engine.
#![cfg_attr(windows, windows_subsystem = "windows")]

use ward::{Builder, StartupExtension};

struct DevEntry;

impl StartupExtension for DevEntry {
    fn attach(&self, builder: Builder) -> Builder {
        let tester_flag = tauri::plugin::Builder::<tauri::Wry>::new("ward-tester")
            .js_init_script(
                "Object.defineProperty(globalThis, '__WARD_TESTER__', { value: true, configurable: false, writable: false });",
            )
            .build();
        builder
            .plugin(tester_flag)
            .plugin(rightkit_control::builder::<tauri::Wry>("ward").build())
    }
}

fn main() {
    ward_dev::become_dev();
    // `right-ctl qa close` asks what there is to restore; this copy never opens the installed app's data.
    if let Some(answer) = rightkit_qa_host::isolated::restore_answer(std::env::args().skip(1)) {
        println!("{answer}");
        return;
    }
    let mut args = std::env::args().skip(1).peekable();
    if args.next_if(|arg| arg == ward_dev::ENGINE_ARG).is_some() {
        ward_engine::run(args.collect());
    } else {
        // Held until the app ends: it is the tester's admission, for this launch only.
        let _session = rightkit_qa_host::isolated::admit_or_exit("ward-dev");
        ward::run(&DevEntry);
    }
}
