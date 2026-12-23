# RightPass completion: swarm plan

Written 2026-12-22 from app commit `67ce1be` and RightKit `origin/main` `4dd23794d`. Status: set as the goal on 2026-12-22; waves 0 to 4 are written, built and tested on the Mac and the Dell. What is left needs a person or a device: see `docs/HANDOFF.md`.

The spec is the ratified register, `../2026-12-11-competitive/REGISTER.md` (RP-C01 to RP-C90), and decisions RP-D01 to RP-D14. This plan says who writes what and in which order. It changes no ruling, except that this chat now owns the packages the register gave to "Neon" and "Savant" (Adrian, 22 Dec).

## Goal text

> Complete RightPass to `docs/plans/2026-12-22-completion/PLAN.md`: every packet in waves 0 to 4 written, gate-built and tested on the Mac and the Dell, all its RightKit packages published, the app holding no business logic, and signed RightPass builds installed on both machines and tested through `rightpass-dev` with synthetic data. Report anything needing a person or a device as blocked, never as passed.

## Where it stands

A 40-agent read-only audit checked all 90 atoms in source, then a second agent tried to refute each result. No atom is finished: 60 have code with gaps, 29 are missing, and 1 needs an outside review. The gate's preflight passes on `main`. Nothing was compiled in this audit, and CI on `main` last failed on 11 Dec.

Checked by the lead in source:

| Finding | Where | Packet |
|---|---|---|
| No signer identity is set, so the CLI, MCP server and browser host cannot be admitted to the vault | `crates/engine/src/owner.rs` | P02 |
| Web recovery always answers "not available in this build" | `rightkit-vault-wasm/src/wasm.rs` | P22, P30 |
| The web vault can delete a revision that is still waiting to sync | `rightkit-vault-wasm/src/session.rs` | P30 |
| A dry run of a sealed import enables the ordinary Import button for a file nobody previewed | `src/views/MigrationView.tsx` | P03 |
| Health reasons in the app do not match the names in RightKit, so some show blank | `src/lib/health.ts` | P03 |
| Every item says "No agent may use this item", even one granted to a workload | `src/views/VaultView.tsx` | P03 |
| Agents cannot be paired from the app | `src/views/AgentsView.tsx` | P37 |

Reported by the audit, to be confirmed inside the packet: business logic still in the app (sync, recovery, workload broker, passkeys, browser, SSH, and several views), 12 RightKit pins behind, and no Android main app or Apple host app.

## How the swarm works

1. **The lead freezes each contract first**: types, method names, file format, test vectors. No writer invents one.
2. **One Haiku writer per packet**, with a named file list. No two running packets share a file. Large packets are split by file at dispatch.
3. **One Haiku refuter per packet**, read-only, checks the diff against the atom's acceptance text. Failures go back to the writer, twice at most, then the lead finishes it.
4. **Agents never build, test, commit, push or publish.** Refuters have no shell. Writers are told so, and the workspace hook refuses raw build commands.
5. **The lead builds** with `gate` on the Mac and the Dell, reads every diff in a security crate, runs the tests, commits and publishes.
6. **One independent `legion:oracle` review per wave** before the next wave starts.
7. RightKit: one package per PR, from a worktree on current `origin/main`. Other chats get the version before a shared package is published.

Haiku does not design cryptography. For P14, P21, P22, P23 and P30 the lead writes the construction and the test vectors, and Haiku writes the code around them. No primitive changes before the specialist review (RP-D03).

## Waves

### Wave 0: a clean base

| Packet | Work | Atoms |
|---|---|---|
| P01 | Bring in `codex/release-standard`; bump the 12 pins; move to `@rightkit/release` 0.6.120-rc.15 or later; retire `rightkit-gate`, `@rightkit/ci`, `scripts/gate.sh`; settle the expired `glib` exception | C01 |
| P02 | Startup as a library function with a hook; `rightpass-dev` with its own broker on a synthetic vault; QA control moved out of the shipped app; real signer identities; remove the echo job. Vault admission in the shipped app is not loosened | C74 |
| P03 | The three P03 bugs above, and the webview clipboard fallback for secrets | (part of C42, C47, C87) |

Exit: `gate build` passes for every workspace on both machines.

### Wave 1: vault core packages

| Packet | Package | Work | Atoms |
|---|---|---|---|
| P10 | `rightkit-password-vault` | Typed records and templates; sole writer of `vault.rs` | C16 C17 C18 C19 C20 C53 C83 |
| P11 | same, `totp.rs`, `hotp.rs` | One-time codes, counters, backup codes | C21 C22 |
| P12 | same, generator files | Passphrases, usernames, site rules, protected history | C23 C24 |
| P13 | same, `search.rs`, `trash.rs` | Search, favourites, tags, history, trash | C49 C50 |
| P14 | same, `rotation.rs` | Root rotation, size limits, crash tests | C09 C12 |
| P15 | same, new modules | Accounts, owner events, travel mode | C52 C55 C76 |
| P16 | same, `engine.rs` | Sole writer; runs after P10 to P15; safe edits and fresh verification | C06 |
| P17 | `rightkit-passkeys` | Browser ceremony, extensions, account chooser, shared CBOR | C79 |
| P18 | `rightkit-clipboard` | Clear timer, Linux | C87 |
| P19 | `rightkit-vault-import` | Safe commit, more formats, attachments, credential exchange, restore | C42 C43 C44 C45 C46 |
| P20 | `rightkit-vault-health` | Honest breach result, advice, developer checks | C47 C48 C90 |

### Wave 2: sync, agents, browser and web packages

| Packet | Package | Work | Atoms |
|---|---|---|---|
| P21 | `rightkit-vault-sync` | Sync driver and join flow moved out of the app; vectors; hostile-server tests | C04 C07 C10 |
| P22 | same | Web recovery, backups, full Emergency Kit, device-signed sign-in replacing the pasted token | C08 C77 |
| P23 | same, and `sync-worker` | Encrypted attachments | C51 |
| P24 | `sync-worker` | Decision record, isolation and quota tests, self-hosted SQLite build | C11 C70 |
| P25 | `rightkit-vault-agent` | Caller identity, budgets, grant list, kill switch | C60 C62 |
| P26 | `rightkit-vault-connectors` | Leak tests, more connectors, owner-defined actions | C61 C66 |
| P27 | `rightkit-vault-ssh` | Agent host, owner socket, key generation, Git signing | C67 C80 |
| P28 | new `rightkit-vault-workload` | Workload broker moved out of the app; OIDC | C65 C81 |
| P29 | `rightkit-vault-native-host`, new extension core | Save, generate, cards, addresses, frames, picker, site rules | C25 C26 C27 C29 C30 C31 C86 |
| P30 | `rightkit-vault-wasm`, new web client | Data-loss fix, passkey unlock, offline | C03 C78 C89 |
| P31 | new `rightkit-email-alias` | SimpleLogin, Addy.io, Fastmail | C54 |
| P32 | `rightkit-vault-mcp`, owner command lane | Read, run, inject for the owner; handles for Prana and CodeRight | C69 C73 |
| P33 | `rightkit-vault-agent` | Credential source for Prana's isolated browser; extension lock signal | C63 C64 |

### Wave 3: the apps (theme, copy, composition and platform glue only)

| Packet | Surface | Atoms |
|---|---|---|
| P34 | Engine cut down to thin adapters over the published packages | (boundary rule) |
| P35 | Desktop records, generator, search, trash, accounts, attachments | (screens for P10 to P15, P23) |
| P36 | Desktop unlock, settings, file pickers, backup, sync | C05 C75 |
| P37 | Agent pairing, grants, kill switch, workloads | (screens for P25 to P28) |
| P38 | Chrome, Edge, Brave and Firefox extension | C28 C32 |
| P39 | Web vault at desktop parity | (screens for P30) |
| P40 | Windows passkeys and app fill | C33 C35 |
| P41 | macOS app fill and Safari | C34 C40 |
| P42 | iPhone, iPad and Mac provider and host app | C36 C37 C88 |
| P43 | Android app and provider | C38 C39 |
| P44 | Linux desktop, CLI, Secret Service | C41 |

### Wave 4: proof (lead-run)

| Packet | Work | Atoms |
|---|---|---|
| P45 | Secret-canary matrix across clients, logs, clipboard and dumps | C13 |
| P46 | 10,000-item speed, memory, keyboard and screen reader | C71 |
| P47 | Review pack for the crypto specialist, licence and provenance, disclosure policy, runbooks | C02 C14 C72 |
| P48 | Signed packages for each platform, update rollback, restore drill | C15 C85 |

### After public release

Ratified as later work (RP-D05), or dependent on an outside party: sharing, links, emergency contact and family or team (C56 C57 C58 C59), external lease providers (C68), Bitwarden agent interoperability (C82), vendor-hosted agents (C84). Not part of this goal.

## Agreed with the other chats

| Chat | Agreement |
|---|---|
| Prana | Owns `rightkit-browser`, approvals and clipboard history; RightPass supplies the credentials behind it. Open: phone approval format, its credential list, state of its browser profiles |
| CodeRight | Owns `rightkit-mcp`. Uses RightPass through `rightkit-vault-mcp`, optional. Will call an extension lock signal. `rightkit-oauth` needs no new token trait |
| MailRight | No clash. Not planning to use email aliases. Needs nothing new in `rightkit-app-lock` |
| ViewRight | PDFs already open from memory. Images need a bytes source in `@rightkit/media-ui`, which it owns |
| HeardRight | Collects `rightkit-credentials` changes (0.5.15, additive). RightPass needs none |
| rustright release | Owns the shared QA host, release and control. `rightpass-dev` waits for its QA host package |

## What only Adrian can supply

| Need | Blocks |
|---|---|
| An independent cryptography specialist (RP-D12) | Storing any real password. Not the build |
| An iPhone, an Android phone and a hardware security key | Passing P42, P43 and part of P40 |
| Chrome Web Store, Firefox Add-ons and Google Play accounts | Store release of P38 and P43 |
| Licence choice: the readiness review records GPL-3.0, the shipped legal text is the proprietary Right Suite licence | Public release |
| Approval of each app release | Every release |

Setting the goal also approves deploying a staging sync Worker to the existing Cloudflare account, with synthetic data only.

## Time

Unmeasured for writing and building. The one measured run is the audit: 40 agents in 11 minutes. The first critical-path step is the Wave 0 `gate build` on both machines.

## State on 22 December 2026, 12:45 IST

* Waves 0 to 3 are written. The RightKit packages are published: 16 crates and 2 npm packages (RightKit pull requests 2545, 2547 and 2548).
* On the Mac, 13 of the app's 15 workspaces built and passed their tests. The desktop app waits for a release tool that knows the new packages; the end-to-end tests had a lint error.
* Dropped: a security key as a way into web recovery. Recovery uses the code only.
* Not listable on Android: saved logins, because the platform gives a provider no export.
* Not run: the Dell build of this version, signed installs, the secret canary, the 10,000-item run, the restore drill, the staging sync server.
