//! The app with tester controls attached, on the tester identity. With `--engine` first it is that app's engine.
#![cfg_attr(windows, windows_subsystem = "windows")]

use ward::{Builder, Presentation, StartupExtension};

struct DevEntry {
    /// The tester works behind the person at this computer: no window, no Dock icon, and the focus stays theirs.
    hidden: bool,
}

impl StartupExtension for DevEntry {
    fn attach(&self, builder: Builder) -> Builder {
        let tester_flag = tauri::plugin::Builder::<tauri::Wry>::new("ward-tester")
            .js_init_script(
                "Object.defineProperty(globalThis, '__WARD_TESTER__', { value: true, configurable: false, writable: false });",
            )
            .build();
        // macOS brings an app to the front when it starts, hidden window or not, unless it is told not to.
        #[cfg(target_os = "macos")]
        let builder = builder.activate_ignoring_other_apps(!self.hidden);
        builder
            .plugin(tester_flag)
            .plugin(rightkit_qa_host::builder::<tauri::Wry>("ward").build())
    }

    fn presentation(&self) -> Option<Presentation> {
        Some(Presentation {
            hidden: self.hidden,
            pill_capturable: true,
        })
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
    // This copy can be ended and started again inside one test session: its data is the run's own.
    if args.peek().is_some_and(|arg| arg == "--qa-restart") {
        println!(r#"{{"restart":true}}"#);
        return;
    }
    if args.next_if(|arg| arg == ward_dev::ENGINE_ARG).is_some() {
        ward_engine::run(args.collect());
    } else {
        // Held until the app ends: it is the tester's admission, for this launch only.
        let session = rightkit_qa_host::isolated::admit_or_exit("ward-dev");
        ward::run(&DevEntry {
            hidden: session.hidden,
        });
    }
}
