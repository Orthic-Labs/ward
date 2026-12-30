English · [简体中文](docs/i18n/README.zh-CN.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Português (Brasil)](docs/i18n/README.pt-BR.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [हिन्दी](docs/i18n/README.hi.md)

<img src="assets/brand/ward.svg" alt="Ward logo" width="96">

# Ward

A password manager for desktop, phone and browser that also lets coding agents use a credential after you approve it.

> **Status: not released.** There is nothing to download yet. An independent review of the cryptography is still open, so use Ward only with made-up test data, never with real passwords.

## What it does

- **A vault on your own devices.** Create, lock and unlock it, search it, import logins, make backups and restore them.
- **Sync between paired devices.** Works offline, settles conflicts, and lets you remove a device.
- **Credentials for coding agents (without exposing secrets).**
  - The MCP server (`ward-mcp`) lets a coding agent use a credential through an allowlisted typed connector after you approve the request in Ward. Ward does not return the secret to the agent. A command you pin receives its secret in its environment, so an agent that can run programs as your user could read it there.
  - The command line (`ward-cli`) is intentionally non-disclosing: it offers `ward-cli status`, `ward-cli lock`, `ward-cli generate`, and `ward-cli completions` only. Commands that print secrets or item lists are removed by design; open Ward directly to view or copy a credential.

## Where each part stands

| Part | State |
|---|---|
| Windows and macOS app | Signed test builds run on our own computers with made-up data |
| Browser extension (Chromium) | Gesture-only MV3 extension built and policy-checked; not in any extension store |
| iPhone and Android apps, Windows passkey provider, web vault, broker for unattended machines | Written; not yet run on a real device, browser or machine |
| Linux | Headless synthetic qualification harness wired; suspend/screen-lock auto-lock still open ([what is missing](docs/LINUX.md)) |

[docs/HANDOFF.md](docs/HANDOFF.md) lists every test, on which computer it passed, and what is still open.

Ward was previously named RightPass until 25 December 2026. Because only synthetic test vaults exist, all app names, binaries (`ward`, `ward-engine`, `ward-cli`, `ward-mcp`, `ward-browser-host`), bundle IDs (`com.orthiclabs.ward`), and native messaging host IDs (`com.orthiclabs.ward.vault`) have been permanently renamed to Ward.

## Security

- [Final release shape and boundaries](docs/WARD-FINAL-SHAPE.md)
- [Cryptography review pack](docs/security-review)
- [What Ward protects when an agent works in a browser, and what it does not](docs/BROWSER_ISOLATION.md)
- [Architecture](docs/pack-v2/02_Architecture.md) and [agent access](docs/pack-v2/04_Agent_Access.md)
- [Report a vulnerability privately](SECURITY.md)

## Working on the code

Rust builds and tests run through `gate`, the build tool from [RustRight](https://github.com/bogusyogi/rustright); package commands run through `pnpm exec`. See [CONTRIBUTING.md](CONTRIBUTING.md).

This repository holds the app's names, wording, screens, configuration and tests. The logic is in RightKit.

| Folder | What is in it |
|---|---|
| `src`, `src-tauri` | The desktop window and its host |
| `crates` | The engine process, the `ward-cli` command line, the MCP server, the browser host, the workload broker, the Windows passkey provider, the phone bridges and the tester build (`dev`) |
| `extension`, `web` | The browser extension and the web vault |
| `apple`, `android` | The phone and Mac providers and their host apps |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | The app's journeys |
| `legal`, `packaging`, `assets` | Legal text, installer parts and the brand files |

## Licence

[Apache License 2.0](LICENSE); see [NOTICE](NOTICE). Third-party software keeps its own licences ([legal/THIRD_PARTY_NOTICES.md](legal/THIRD_PARTY_NOTICES.md)). The Ward name and logo are not licensed: section 6 of the licence grants no trademark rights.

Made by [Orthic Labs](https://orthiclabs.com), a trading name of Rotten Hand LLC.
