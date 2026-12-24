# RightPass

A password manager for Windows, macOS, iPhone, Android, browsers and the web, with credential access for coding agents. The desktop CLI reports minimal status, locks the vault and generates new passwords. It does not expose stored items or credentials. The owner can reveal a specific field in the app. Paired agents use separately authorized typed connector operations; the MCP caller never receives the stored credential. This separation is not a guarantee against another process with equivalent OS access. Not released. Use only synthetic data until the cryptography review is done.

This repository holds the app's names, wording, screens, configuration and journeys. All logic is in the RightKit packages it pins (RightKit `docs/APP-BOUNDARY.md`).

| Folder | What it is |
| --- | --- |
| `src`, `src-tauri` | The desktop window and its host |
| `crates` | The engine process, the `rp` command line, the MCP server, the browser host, the workload broker, the Windows passkey provider, the phone bridges and the tester build (`dev`) |
| `extension`, `web` | The browser extension and the web vault |
| `apple`, `android` | The phone and Mac providers and their host apps |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | The app's journeys |
| `legal`, `packaging`, `assets` | Legal text, installer parts and the brand file |

| Read | For |
| --- | --- |
| `docs/HANDOFF.md` | What works, what was tested and what is still open |
| `docs/pack-v2` | The design: architecture, web vault, agent access, work orders and gates, risks, leaving NordPass |
| `docs/security-review`, `docs/runbooks` | The cryptography review pack; restore and rollback |
| `docs/BROWSER_ISOLATION.md`, `docs/WORKLOAD_BROKER.md`, `docs/LINUX.md` | Agents in a browser, unattended machines, Linux |

Rust builds and tests run only through `gate`; package commands run through `pnpm exec`.
