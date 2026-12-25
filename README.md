# Ward

Ward lives in [Orthic-Labs/ward](https://github.com/Orthic-Labs/ward).

A password manager for Windows, macOS, iPhone, Android, browsers and the web, with credential access for coding agents. The MCP server never reads a credential. After the owner approves each request in the window, `rp read` and `rp totp` print a secret, `rp run` gives secrets to a program, and `rp inject` prints a filled template or writes it to a file. An agent running these commands can see what they print. Not released. Use only synthetic data until the cryptography review is done.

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

## Licence

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE); third-party software keeps its own licences ([legal/THIRD_PARTY_NOTICES.md](legal/THIRD_PARTY_NOTICES.md)). The Ward name and logo are not licensed: section 6 of the licence grants no trademark rights.
