# Ward audit and plan, 29 December 2026

Read-only work on Ward at `cc25e53` (branch `feat/cf-setup-relay-and-signin-apps`) and the RightKit checkout at `0c4b9919e2`. It began read-only. From 15:23 IST on 29 December it was not: this folder is committed on the working branch, the other session's RightKit repin and a Tauri version fix are committed with it, Gate was run, and one finding was reproduced on built binaries. 01 §7 is the record.

## Files

| File | What it is |
|---|---|
| [ward-flow.html](ward-flow.html) | Flowchart: the customer journey in nine stages and the data journey of one password, with the state of every step. Open in a browser |
| [ward-mockups.html](ward-mockups.html) | Fourteen screens: web vault (4), desktop app in the RightKit shell (4), browser extension (1 figure), iPhone (5). Each caption says what exists today and which plan step adds the rest |
| [ward-identity.html](ward-identity.html) | Proposed identity: the mechanism, the accent with two alternates and measured contrast, type, and the desktop vault in both shell forms (with sidebar, and rail with no sidebar). A proposal: nothing in it is approved or shipped |
| [00-ARCHITECTURE.md](00-ARCHITECTURE.md) | The final architecture, locked 29 December 2026 on Adrian's nine rulings. Wins over every other file here. Nothing is open; two things are untested |
| [01-REPO-AUDIT.md](01-REPO-AUDIT.md) | The repository audit: scanner results, eight findings that stop a real user, twenty-four security findings, the TypeScript-logic count, documents that disagree with the code, the regression replay |
| [02-SUBSYSTEMS.md](02-SUBSYSTEMS.md) | Ward in fourteen subsystems, each compared with open-source products; the US cryptographic standards question; the gap against 1Password and NordPass; what else is missing |
| [04-SOURCES.md](04-SOURCES.md) | A source link and a verdict for every outside claim in the comparison, the claims that were wrong and what changed, and the source tables for Dashlane, Keeper and Apple Passwords |
| [05-WORK-ORDERS.md](05-WORK-ORDERS.md) | One work order per lane (ten, plus the lead), each ready to hand to an agent: what it owns, its steps in order, what it waits on, Adrian's own words it answers to, and what the lead will run before a step is called done |
| [06-CONTRACTS.md](06-CONTRACTS.md) | The contracts between lanes, frozen by the lead so lanes can code at once: keys from the master password, the Worker proof, the access ticket, the account service routes, the format, the engine seams and the browser host. Not compiled or run |
| [03-IMPLEMENTATION-PLAN.md](03-IMPLEMENTATION-PLAN.md) | The plan: 71 steps in tables plus P7.0 (a step for this week), in nine phases, executed as ten parallel lanes with named sub-agents and no shared files. Every step names its RightKit crate and the TypeScript it deletes. Includes the agent CLI design, the server design, Adrian's answers of 29 December and the one question still open |

## What you asked for, and where it is

| Request | Where |
|---|---|
| Lay of the land, read-only audit of the repo | 01 |
| `/legion:regression` | 01 §3 |
| Flowchart in HTML, not an artifact: customer journey and data journey | ward-flow.html |
| Mockups of web, desktop (RightKit shell) and iOS, alongside the plans | ward-mockups.html |
| Break Ward into subsystems; audit each against open-source products; plan to parity | 02 §1 to §14, 03 |
| US government cryptographic standards | 02, "US government cryptographic standards"; 03 P2.1, P2.2 |
| Compare with 1Password, NordPass and other closed products | 02, "Closed products" |
| Native passkeys and biometrics on every OS, usable whenever the OS asks | 02 §8, §9; 03 Phase 4 |
| "What else am I missing?" | 02, last section |
| Server keys in `.env` files; the other "Ward" on GitHub | 02 §13; 03 Phase 7 (P7.0 is a step for this week) |
| A CLI so an agent such as Muse can pull a password | 02 §12; 03 Phase 6 |
| All business logic in RightKit, no TypeScript | 01 §2 (count); 03 rules, P1.9, and the deletion table |

## Checks

| Check | Result |
|---|---|
| `legion audit` scanner phase on `cc25e53` | Ran. 47 checked, 48 gaps, 14 not applicable, 256 findings |
| `legion audit` lens reviews (258) | Not run. Formal verdict is therefore UNKNOWN |
| Seven subsystem readers over Ward and RightKit | Ran. Findings in 01; eight re-checked by me in source, S1 included, the rest relayed |
| `legion regression check` | Pass. 12 cases, frozen version 1 |
| `legion regression replay` at `33ee7fd` | Pass. 12 of 12 direct |
| Same 12 checks by hand on this branch | Pass, unrecorded (the check file is not on this branch) |
| Regression replay on `main` | Not run (the check file is not on main) |
| Gate preflight, build, tests | Run from 15:23 IST. Fail on `cc25e53` (stale pins); pass with the repin and the Tauri fix. See 01 §7 |
| Browser-host journey on built binaries | Run: finding S1 reproduced; a later step fails, cause not established |
| Any device, real browser journey or live Cloudflare run | Not run |
| Flowchart rendered | Pass at 1280 px and 375 px, light theme: no horizontal overflow, all sections inspected at 1280 px. Dark theme not inspected |
| Mockups rendered | Pass at 1280 px, light theme: fourteen frames inspected, no clipped panel. Dark theme and narrow widths not inspected |
| Sources for the competitor comparison | Checked by two research readers on 29 December; I opened two sources myself. Two claims were wrong and are corrected, about a dozen are marked unconfirmed, and Dashlane, Keeper and Apple Passwords are added. See 04-SOURCES.md |
| Outside reads of this audit | Three, none run by Legion: a Codex static scan of this branch (0 findings, one hardening gap), a GPT validation, and a second Codex scan of `main` (7 findings, 4 high). All checked against source; what held is applied and listed in 01 §6 |

## The five things to know

1. **A real user cannot finish the journey on any platform but the first browser.** A web-only user has no way into a second browser, the iPhone cannot hold a vault, the desktop app stops serving the extension when its window closes, and no OS credential prompt is proven anywhere (01, A1 to A8).
2. **One finding changes the threat model.** Any program running as the user can ask the browser host for a site's password while the vault is unlocked (S1). I confirmed it in source (the host treats its command line as an unproven claim, and the engine's reveal asks for no approval). The project's own QA journey does exactly this and asserts the password comes back, and a second outside scan found it independently. I then reproduced it on built binaries on 29 December (01 §7).
3. **The TypeScript rule is broken by about 7,800 non-blank lines today**, 1,293 in Ward and 6,531 in RightKit's web package. Phase 1 deletes them and adds a lint rule so it stays fixed.
4. **The US standards do not bind Ward, but there is one real gap.** Keys sent between devices are wrapped with X25519 alone and sit in the server log. Fix it before the format freezes; it cannot be fixed afterwards for data already recorded.
5. **Agents use a secret and never see it.** You ruled on 29 December that no agent is handed a value (00, R3). Muse fills or calls through Ward.

## Things to be straight about

- **Other sessions write in this folder.** The handover said to stop the other agent first; I did not. Its uncommitted repin was found at 15:23, kept and committed. The suite QA migration (the qaboss chat) also edits `qa-e2e/go` here; its uncommitted edits are its own and are left alone.
- **One researcher's web search included the word "Headspace"** alongside a generic query about server secrets. No address, key or personal detail was sent. The rule is to keep project names out of outside requests, so you should know.
- **Competitor facts were not re-checked by me.** They come from the research pass. NordPass's own site refused to load, so some NordPass rows rest on secondary sources.
- **Three research pages carried text addressed to AI agents.** The researchers reported it and followed none of it.
- **One finding has been reproduced by a run (S1). The rest are from reading source.**
- **RightKit was read at the local checkout, not at the versions Ward pins.** Each RightKit finding needs confirming at the pinned version (P0.11).
- **`docs/plans/2026-12-29-audit.zip` is older than these files.** It was made before the lanes, the corrections in 01 §6 and findings S21 to S24.
- **No dates are given.** There is no measured run to base one on.
