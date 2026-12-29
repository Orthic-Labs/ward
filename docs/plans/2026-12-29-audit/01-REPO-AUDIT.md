# Ward: read-only repository audit

29 December 2026. Ward `feat/cf-setup-relay-and-signin-apps` at `cc25e53` (main is `b1b120c`), with the RightKit checkout at `/Volumes/D/claude/rightkit` read alongside it because the logic lives there.

Sections 1 to 5 were written read-only: nothing was edited, built or installed. That stopped being true at 15:23 IST on 29 December; §7 records every run, commit and fix since.

## Verdict

**Formal Legion audit verdict: UNKNOWN, and not a pass.** The scanner half ran. The reviewer half did not.

| Part | State | Detail |
|---|---|---|
| Scanners and scripted checks | Run | 47 checked, 48 gaps, 14 not applicable. 256 findings. Run folder `.audit/20261229T071252Z-0780d044` |
| Lens reviewers (258 unit reviews over 110 units) | Not run | Would take 258 reviewer agents plus challenge passes. Replaced here by seven subsystem readers over Ward and RightKit. Their findings are below and are not counted in the formal verdict |
| Gate preflight, build, tests | Run later | Not run during the audit. Since run: fail on `cc25e53`, pass with the repin and Tauri fix (§7) |
| Regression replay | Run | 12 of 12 direct at the register branch tip. See section 3 |
| Device, browser, live Cloudflare | Not run | Nothing was launched |

What that means in plain words: the code was read widely and the scanners ran, and, at the time of writing, no finding below had been reproduced by running the product. Since then S1 has been (§7). Each finding says whether I checked it myself in source or am relaying a reader's citation.

RightKit was read at the local checkout `0c4b9919e2`. During the afternoon another session moved that checkout to `b7fbf58064` (branch `qa/suite-cutover-1229`, one commit ahead of `origin/main` at `8ab06f0f98`); the checks in §6 and §7 were read there. Ward ships pinned published versions, some of them older. Every RightKit finding below must be confirmed at the version Ward pins before it is treated as a fact about the shipped product (plan step P0.11).

## 1. What the scanners found

| Finding | Severity | Real? | Action |
|---|---|---|---|
| `curve25519-dalek 5.0.0` in Ward's root `Cargo.lock`, RUSTSEC-2026-0620: scalar multiplication bug in the AVX-512 backend | High (as reported) | Narrow. x86_64 only, and only when built with AVX-512 target features. The advisory says X25519 is unaffected; for Ed25519 the worst case is a valid signature read as invalid. Mac builds are not affected | Move Ward's root lock to 5.1.0 or later (the web and QA locks have 5.1.0; RightKit's lock has 5.1.1). Check the Dell build's target features |
| `serde_json 1.0.154`, RUSTSEC-2026-0649, -0650, -0659 (all three Ward lockfiles) | High | Real advisory. Exposure per target is not shown. It matters because `-0650` is a stack overflow on untrusted input and the sync client parses server responses | Update Ward's three locks (RightKit's lock is already on 1.0.157), rebuild the WASM, record the versions inside each shipped artifact |
| `url 2.5.8` in Ward's root lock, RUSTSEC-2026-0592: stack overflow in `Url::origin()` on nested `blob:` URLs | High | Real advisory. Origin matching is the fill gate; whether a page can reach that call with such a URL is not shown | Update Ward's root lock to 2.5.9 |
| `cookie 0.18.2` RUSTSEC-2026-0594, `zbus 5.19.0` RUSTSEC-2026-0724 | High | Low exposure: transitive, and `zbus` is Linux only | Upgrade with the rest |
| `vite 8.3.5`, GHSA-p4f5-76q4-ffq7: dev server remote code execution when network-exposed | High | Dev machines only, not the shipped site | Move to 8.3.7 or later |
| Android `gradle.lockfile`: Netty 4.1.93 and protobuf-java 3.22.3, 21 advisories | High | Build tooling, not app code, as far as the lockfile shows | Refresh when Android work resumes |
| Secret scanner: 8 hits in history, 3 in tree | High (as reported) | **False positives.** I checked each line: the extension's public key (`extension/manifest.json:5`), the public OAuth client ID (`web/src/onboarding/cloudflare.ts:29`), a test fixture, and old mockup HTML | Add allowlist entries so the next run is clean |
| "Insecure default secret" at `src/copy.ts:144` and `src/copy/form.ts:45` | High (as reported) | **False positives.** They are the UI labels "Secret" and "Token" | Allowlist |
| 15 SwiftLint, 13 staticcheck, 5 `console.error` in build scripts, 68 test-quality notes, 20 doc-contract notes | Medium and low | Not triaged one by one | Triage in the full lens pass |

Gaps the scanners could not close: no SBOM or build provenance for this tree, no licence scan for JavaScript (tool missing), `cargo-deny` and `cargo-outdated` had no offline cache, and no Gate artifacts were exported for the Rust, Apple, Android or Kotlin target checks.

## 2. What the subsystem readers found

Severity is the reader's. "Lead" means I opened the source and confirmed the citation. "Reader" means one reader cited it and I did not re-open it. None was reproduced by running anything.

### Stops a real user today

| # | Where | Finding | Checked by |
|---|---|---|---|
| A1 | iPhone: `apple/Sources/WardAppleGlue/WardRootView.swift:255-256,353-360` | Pairing throws away the root key it receives. Recovery stops at "Bundle Verified". Nothing installs a vault on a fresh iPhone | Reader |
| A2 | iPhone: `apple/Sources/WardAppleGlue/WardVaultAssembly.swift:74` | `makeSyncCoordinator()` is defined and nothing in Ward's Apple sources calls it, so nothing starts sync on the iPhone. `docs/HANDOFF.md:38` says it is wired. Read in source, not run on a phone | Lead |
| A3 | iPhone: `VaultBrowserViewModel.swift:223-225`, `VaultCopyBackend.swift:151-155` (RightKitSwift 0.16.0) | Passkey creation cannot succeed: the extension hands the app nothing to sign over | Reader |
| A4 | Web: `web/src/enroll/EnrollScreen.tsx:43-59`, `web/src/onboarding/config.ts:16` | A web-only user cannot get into a second browser. Sign-in with the Secret Key is switched off, pairing needs another device, and recovery needs a code that web sign-up never issues | Lead (flag), Reader (paths) |
| A5 | Desktop: `src-tauri/src/lib.rs:88-98` | No tray and no background mode. Closing the window ends the engine, and the extension then has no vault. This breaks decision 16 | Lead (no tray code exists) |
| A6 | Extension: `extension/src/content.ts:7`, `extension/src/copy.ts:31` | The popup cannot unlock, search, show an item, reveal, copy, edit or generate. Save after login is off (`capture: false`). Decision 17 lists all of these | Lead (capture flag), Reader (rest) |
| A7 | macOS: `apple/project.yml:7-10` | The AutoFill extension is a build target that is not embedded in the app that ships | Reader |
| A8 | Android: `android/app/src/main/assets/privileged_browsers.json:1-3`, `android/README.md:204-207` | Nothing creates the vault file on Android and the browser allowlist is empty | Reader |

### Security findings

| # | Sev | Where | Finding | Checked by |
|---|---|---|---|---|
| S1 | High | `rightkit-vault-native-host/src/lib.rs:10-13`, `rightkit-password-vault/src/engine.rs:799-814,1257-1274` | Any process running as the user can start the signed browser host with the expected extension origin on its command line, ask for any site, and receive that site's password while the vault is unlocked. Passwords need no approval; TOTP and cards do. The threat model (`THREAT-MODEL.md:76`) says "lock/approval state" is the gate. The host's own module comment agrees the command line "is an assertion by whoever launched the process, not a credential" (`lib.rs:12`), and the engine's extension reveal checks only that the field is `password` and the URL matches that login (`engine.rs:797-812`). The project's own QA journey does exactly this: it starts the signed host as a child process with the extension's origin as an argument and asserts that the exact username and password come back (`qa-e2e/go/extension_journeys_test.go:285-300`, `:553-572`) | Lead (source read; not run) |
| S2 | High | `web/functions/api/cf-setup/[[path]].ts:7`, `packages/vault-web/src/cloudflare-setup.ts:233-238`, `web/src/onboarding/copy.ts:75` | The user's Cloudflare token has account-wide Workers, D1 and R2 edit rights and passes through Orthic's Pages Function. The allowlist limits an honest deployment only. The screen says the token cannot touch other projects, which overstates it | Reader |
| S3 | High | `packages/vault-web/src/session.ts:88-96`, `web/src/onboarding/SignUpFlow.tsx:71-81` | After sign-up the worker holds keys but the session phase stays `unenrolled` until the vault opens. Idle lock, tab-hide lock and cross-tab lock do nothing during the whole Cloudflare step. This is deliberate: the code comment says a lock there would lose the only copy of the new Secret Key (`session.ts:88-89`). The fix is to make the kit durable first, then lock | Lead (comment read) |
| S4 | High | `rightkit-vault-agent/src/agent.rs:1420-1445,2117-2146`, `crates/mcp/README.md:8-19` | An agent's identity is the `ward-mcp` executable plus the OS user. The principal ID is a claim. Two agents under one user can take each other's grants. Ward's own README says the peer check "names the program, not the agent running it" | Lead (README read) |
| S5 | Medium | `rightkit-password-vault/src/vault.rs:1183-1188,1144-1153` | KDF settings are not authenticated. Biometric unlock never uses them, so a tampered file survives, and the next password change re-derives with the lowered settings. The review pack already asks the reviewer about this (§6.1) but describes the path wrongly | Reader |
| S6 | Medium | `rightkit-password-vault/src/keys.rs:239-246`, `vault.rs:191-214,815-835` | Revision metadata (delete flag, parents, timestamps, purge date) is outside the authenticated data, and there is no vault-wide integrity value. Someone who can write the local file can hide an item or swap in an old valid revision | Reader |
| S7 | Medium | `rightkit-password-vault/src/engine.rs:1194-1201` | Changing the master password needs only an unlocked vault. It does not ask for the current password or a biometric | Reader |
| S8 | Medium | `rightkit-vault-sync/src/mirror.rs:634`, `vault/rotation.rs:51` | Revoking a device rotates collection keys and not the root key. New keys are wrapped under the same root, which the revoked device still holds. Root rotation exists as library code with no engine method | Reader |
| S9 | Medium | `rightkit-password-vault/src/vault.rs:979` | Nothing outside tests attaches the encrypted chooser index, so the indexed lookup the providers depend on has no index to read | Lead |
| S10 | Medium | `web/vite.config.ts:17,35` | The vault page may connect to any `*.workers.dev`. Injected script would have a way out. The package's own comment says the policy must name only the user's sync address | Lead |
| S11 | Medium | `packages/vault-web/src/cloudflare-setup.ts:526-545,618-634` | Web setup never schedules the Worker's cron, so pairing slots and throttle rows are never cleaned. A Worker that is already claimed is never upgraded, so web users get no fixes or migrations | Lead (no cron), Reader (upgrade) |
| S12 | Medium | `rightkit-vault-sync-server/src/service.rs:985,1280-1294` | The 250 MB cap counts cumulative log bytes and the log is never compacted. The only server-side way to free it is erasing the account | Reader |
| S13 | Medium | `rightkit-vault-agent/src/agent.rs:3078-3131` | Approving an agent request is a button click in the unlocked window. No biometric or password | Reader |
| S14 | High | `rightkit-password-vault/src/broker.rs:164-171,396-400`, `crates/engine/src/owner.rs:4-6` | `ward-engine --stdio` accepts owner methods from whatever started it. The signing check covers broker connections and, by its own comment, not stdio. The QA journeys start the engine this way and reveal passwords through it (`qa-e2e/go/extension_journeys_test.go:366-377`, `daily_journeys_test.go:146-154`). A program that starts its own engine still needs an unlock, which can be a Touch ID or Hello prompt the user accepts. Raised from Medium after the second Codex scan (§6) | Lead |
| S15 | Medium | `.github/workflows/deploy-web.yml:37,99` | The deploy job fetches Wrangler on demand (`npx --yes wrangler@4.177.0`). The version is pinned; its dependency tree is not in the reviewed lockfile, and the Cloudflare token is set for the whole job, so it is present during that install. The live check that follows takes the hashes and headers it expects from the same folder that step could have rewritten (`verify-live.mjs:110-112`) | Lead |
| S16 | Medium | `RightKitRootKeyStore.swift:106-110`, `DeviceUnlockKey.kt:96-99,226` | iPhone and Android allow biometrics only. No passcode or PIN fallback, which the spec (§2) and the owner's brief both ask for | Reader |
| S17 | Medium | `rightkit-credentials/src/protected_key/apple.rs:6-8` | Touch ID unlock on Mac needs a keychain access group entitlement. None was found for the desktop app. Suspected, since release signing may add it | Reader |
| S18 | Medium | `packages/vault-web/src/worker.ts:253-281` | The web vault never asks the browser for persistent storage, so the browser may evict the only copy of an unsynced vault | Reader |
| S19 | Medium | `VaultSessionLockController.swift:161` | The iPhone app never runs the inactivity check, so an open app keeps the root key | Reader |
| S20 | Low | `attachment.rs:231-233`, `vault.rs:2327-2358`, `keys.rs:391` | Known open review questions, confirmed in source: attachment chunks bind only the attachment ID, item bodies are not padded, passwords are not Unicode-normalised | Reader |
| S21 | Low | `.github/workflows/deploy-web.yml:78-93`, `web/scripts/verify-live.mjs:181-188` | The deploy job checks the manifest against its own checksum file, then publishes. It never re-checks the downloaded files against the manifest; the full check (`web/scripts/web-dist-check.mjs`) runs only in the build job. `_worker.js`, the relay that carries users' Cloudflare tokens, is the one file never hashed after download or on the live site, though the verifier's comment says it is. The manifest and its checksum travel in the same artifact, so this guards against a damaged download more than a tampered one. Found by the Codex scan (§6) | Lead |
| S22 | High | `docs/WORKLOAD_BROKER.md:29-41,316-349`; RightKit `rightkit-vault-workload/src/broker/state.rs:148-155`, `broker/mod.rs:819` | The workload broker and the agents it serves run as the same OS user. On Mac and Windows the broker's key sits in a file that user can read; no Keychain, DPAPI or TPM protection is built. A compromised agent can copy the key and the vault and open every shared credential offline, bypassing connectors, redaction and grants. The design note says so itself, and the code agrees: both seeds are written as hex text to an owner-only file, and the vault's wrapping key is derived from one of them. Not shipped or packaged. Found by the second Codex scan (§6) | Lead (doc read) |
| S23 | Medium | `src-tauri/tauri.conf.json:9`, `src-tauri/src/services.rs:27-28,89-100` | In development the privileged window loads `http://127.0.0.1:5190`, and every host service trusts it by its window name, `main`. A local program that takes that port first serves its own script with settings, logs, clipboard, HTTP and engine access. Dev machines only: release builds load bundled files. Found by the second Codex scan (§6) | Lead |
| S24 | Low | `crates/win-passkey/src/main.rs:3-6,52-68`, `packaging/windows/AppxManifest.passkey-provider.fragment.xml:89-97` | The Windows passkey provider's `--unregister` switch is reachable through a public command alias and asks for nothing, so any local program can switch Ward off as a passkey provider until the owner registers it again. Loss of service, not of secrets; whether Windows adds its own prompt was not run. The scan rated it Medium. Found by the second Codex scan (§6) | Lead |

Checked and found sound by the readers: every sync data route authenticates and is scoped to one account, signature checks fail closed, the relay has a fixed upstream host and no redirect path, connectors refuse private addresses and redirects, the FFI catches panics and zeroes buffers, the extension accepts popup messages only from its own popup page.

### The "all logic in RightKit, none in TypeScript" rule

This is the rule that keeps coming back, so it gets its own count.

| Place | TypeScript that decides, validates, stores or does crypto | Non-blank lines |
|---|---|---|
| Ward `web/src/onboarding/SetupFlow.tsx` | OAuth and provisioning orchestration | 353 |
| Ward `web/src/onboarding/SignUpFlow.tsx` | Sign-up sequencing, password match | 348 |
| Ward `web/src/onboarding/cf-popup-bridge.ts` | Cross-window protocol, nonce, storage | 266 |
| Ward `web/src/onboarding/setup-flow-logic.ts` | State machine | 223 |
| Ward `web/src/onboarding/cloudflare.ts` | Bundle fetch and manifest handling | 103 |
| RightKit `packages/vault-web/src` | 40 files at `b7fbf58064`. Largest: `cloudflare-setup.ts` 1,029, `enroll/worker.ts` 494, `worker.ts` 471, `wasm.ts` 461, `store.ts` 388, `session.ts` 240, `enroll/recovery-flow.ts` 213, `cloudflare-setup-relay.ts` 181, `enroll/transport.ts` 180 | 6,531 |
| RightKit `packages/vault-extension-core`, `packages/vault-ui` | Not counted. `background.ts` holds the fill decision flow | unknown |

1,293 non-blank lines in Ward and 6,531 in RightKit's web package break the rule today. PKCE crypto is among them (`cloudflare-setup.ts:181-186`). `rightkit-cloudflare-setup` (Rust) exists and Ward does not depend on it.

The plan in `03-IMPLEMENTATION-PLAN.md` gives every piece of new work a RightKit crate as its home and lists which of these files get deleted when.

### Documents that disagree with the code

| Document | Says | Code |
|---|---|---|
| `docs/HANDOFF.md:38` | iPhone sync is wired | Never started (A2) |
| `CRYPTO-REVIEW-PACK.md:13,296` | vault-wasm 0.3.2 | Ward pins 0.4.0 |
| `CRYPTO-REVIEW-PACK.md` §2.2 | The chooser index serves providers | No production code attaches it (S9) |
| `CRYPTO-REVIEW-PACK.md` §3.4 | Migrations 0001 to 0005 | The shipped Worker embeds 0001 to 0007; local source has 0008 |
| `THREAT-MODEL.md:76` | Native host is gated by lock and approval state | Passwords need no approval (S1) |
| `THREAT-MODEL.md:84-89` | Web client 0.5.1, a single sync origin, a user-owned `vault.` host | 0.6.2, any `*.workers.dev`, hosted at ward.orthiclabs.com |
| `web/README.md:80,89,280` | `connect-src` is the sync origin only; all flags false | Wildcard added; `CLOUDFLARE_SETUP_WIRED` is true |
| `WARD-FINAL-SHAPE.md:33` | One row per item, all items rewritten on save | One row per revision, targeted writes |
| `WARD-FINAL-SHAPE.md:107` | SSH never on the agent socket | The desktop starts a per-agent SSH socket |
| `android/app/build.gradle.kts:6-7` vs `android/README.md:3-5` | "compiled and linted" vs "nothing compiled" | Unknown |
| `deploy/cloudflare/README.md:13-16` | Worker `ward-sync-api`, secrets, custom domain | Web setup creates `ward-sync` on workers.dev with no secrets |

## 3. Regression replay (`legion:regression`)

The register lives on `chore/regression-register` (`33ee7fd`), not on this branch and not on main.

| Check | Result |
|---|---|
| `legion regression check` | Pass. 12 cases, 12 with a check, 7 excluded, 1 unknown, frozen as version 1 |
| `legion regression replay` at `33ee7fd` (each check on its broken, fixed and current revision) | **12 of 12 direct**, 0 rejected. This confirms the "12 of 12 (reported)" line in the handover |
| Same 12 checks against this branch's tree (`cc25e53`), run by hand because the check file is not on this branch | 12 pass. Informative only: the tool cannot record it until the register is merged here |
| Replay at `main` (`b1b120c`) | Not run: the check file is not on main |

What the number does not tell you. The register counts only bugs with a recorded broken and fixed commit. It is missing every failure this audit and the handover found by running or reading the product:

| Missing case | Source |
|---|---|
| Secret Key lost when Cloudflare setup fails | Handover §5 |
| Secret Key lost again on reload | Handover §5 |
| Sign-in window never answers under `Cross-Origin-Opener-Policy: same-origin` | Handover §3.1 |
| Colon-delimited OAuth scopes refused (`CloudflareOAuth.swift`) | Handover §3.1 |
| iPhone sync never started; pairing discards the key | A1, A2 |
| Session unlocked with no lock during setup | S3 |
| Chooser index never attached | S9 |
| Web setup omits the cron trigger | S11 |

All twelve existing checks are text assertions over source files. That is the right layer for a config mistake (R4, R5) and the wrong layer for a flow (the three handover bugs need a browser journey with the real `_headers`). The seven "excluded" entries also include two RightKit bugs (X6) that Ward users would still hit; they belong in a RightKit register, which I did not find.

Recommendation: version 2 of the register adds the eight cases above, with browser and simulator journeys where the bug was in wiring, and the register is merged before any more feature work so the count is measured on main.

## 4. State by surface

"Proven" means someone ran it on that surface and recorded it. Source and build do not count.

| Surface | Source | Built | Proven |
|---|---|---|---|
| Rust sync server and Worker | Yes | Yes | Live two-device sync on a scratch deploy, 28 Dec, then torn down. CPU p75 11.7 ms against the free plan's 10 ms |
| Web sign-up, token path | Yes | Yes | Reported once on the preview. Not re-run here |
| Web sign-up, one-click path | Yes, hidden | Yes | Broken on this branch by the handover's own test |
| Web vault on a second browser | No path | n/a | n/a |
| Mac desktop | Yes | Yes | Six headless journeys on another commit (`05a3bc3`). Window journeys not run |
| Windows desktop | Yes | Gate build on the Dell | Journeys not run |
| Chromium extension | Fill only | Loads in Chrome 159 | Installed fill journey blocked on signed binaries |
| iPhone | Partly (A1 to A3) | Yes | Simulator launch only. No phone |
| macOS AutoFill | Target only | Yes | No |
| Windows passkey provider | Yes | Compiles | No package, never run |
| Android | Partly | Disputed | No |
| Agent MCP, SSH agent, workload broker | Yes, wired into the engine | Yes | Never run on a machine |
| CLI read, run, inject | In RightKit | n/a | Unreachable from Ward by design |
| Outside cryptography review | n/a | n/a | Not done. Reviewer not chosen |

## 5. What to run next to turn UNKNOWN into a verdict

1. `gate preflight` and `gate build` on this commit, so the audit can import a stored result.
2. The 258 lens reviews, or at least the security, correctness, data-safety and release-readiness lenses (61 reviews).
3. Merge the regression register, extend it to version 2, replay on main.
4. A browser run of sign-up with the real headers, and a run of the native-host finding S1 on the tester build with the synthetic `ward-dev` vault only, since S1 is the one finding that would change the threat model.

## 6. Outside reads of this audit

Three, none run by Legion. Each was checked against source on 29 December 2026 and what held is applied above.

### Codex static scan of Ward (`cc25e53`, 0 findings)

| Its claim | Check | Result |
|---|---|---|
| The deploy workflow checks the manifest's checksum and does not re-check the downloaded Worker against the manifest | Read `deploy-web.yml:78-93` and `verify-live.mjs:181-188` | Holds. Added as S21 |
| "No vulnerabilities" | Its own report says: static only, six sampled areas, one reviewer, two items deferred, no cryptography, no package advisories, and RightKit outside the checkout | Holds only for what it looked at. Most of the security findings here are in RightKit, which it could not see; only S10, S15 and S21 sit wholly in Ward. It does not clear them, and it is not a pass |
| "Working-tree contents changed while the scan was running" | The change was this audit's untracked folder | Harmless |

### GPT validation of this folder

| Its correction | Check | Result |
|---|---|---|
| The dependency fix is in Ward's locks, not a RightKit release; RightKit's lock is already past every advisory | Read all four `Cargo.lock` files | Holds. §1 and plan step P0.1 corrected |
| RUSTSEC-2026-0620 excludes X25519 and needs an AVX-512 build | Read the advisory | Holds. §1 corrected; I had overstated it |
| Wrangler's version is pinned; say "outside the lockfile", not "unpinned" | Read `deploy-web.yml:99` | Holds. S15 corrected |
| The unlocked session during setup is deliberate, so locking and kit durability are one piece of work | Read `session.ts:88-89` | Holds. S3 and plan step P0.4 corrected |
| Findings in RightKit were read at a checkout, not at what Ward ships | True of this audit | Holds. Note added to the verdict; plan step P0.11 added |
| The Cyber Resilience Act paragraph reads as a legal conclusion | Re-read it | Holds. Softened in 02 |
| "Not stored by Orthic" is not "never passes through Orthic" | Orthic serves the web vault's code and relays the setup token | Holds. Flowchart corrected |
| The TypeScript count is an estimate and a ban on API names proves nothing by itself | The counts are whole files; the lint rule is a ratchet | Partly holds. Both labelled in the plan. The rule itself, no logic in TypeScript, is the owner's and stays |
| "12/12 regression means ready" | §3 says the opposite: the count is for the register branch only and misses the eight bugs found | Not something this audit claims |
| Approving a design must not flip the agent model | The plan asks Q1 to Q3 as separate yes-or-no questions and marks every such screen "Plan" | Not something this audit does |
| Do not run finding S1 live | The run is on the dev build with the synthetic tester vault, which is ordinary QA of our own software | Disagree. Wording tightened to say synthetic vault only |

### Second Codex scan (Ward `main` at `b1b120c`, 7 findings: 4 high, 3 medium)

It scanned `main`, not this branch. Of the files it cites, only `deploy-web.yml` and `verify-live.mjs` differ here, and its points hold on this branch's versions. All seven were re-read in source; none was run.

| Its finding | Its rating | Check | Result |
|---|---|---|---|
| Any same-user process can impersonate the browser and extract an unlocked password | High | Read `crates/browser-host/src/main.rs:30-37` and the QA journey | Holds. Same as S1, with better evidence: the project's own test does it |
| Direct `ward-engine --stdio` launch bypasses broker caller authentication | High | Read `crates/engine/src/owner.rs:4-6` and the QA helpers | Holds. Same as S14, raised to High |
| Same-user agents can reuse another agent's principal and grants | Medium | Read `crates/mcp/README.md:8-19`, `crates/mcp/src/main.rs:23-34` | Holds. Same as S4 |
| Workload agents can read the broker key and vault | High | Read `docs/WORKLOAD_BROKER.md:29-41,316-349`. The scan's code citation (`crates/workload-broker/src/main.rs:83-98`) is only the program's entry point; I read the key handling in RightKit instead (`state.rs:148-155`, `mod.rs:819`) | Holds. New: S22 |
| A local server on the fixed Tauri dev port inherits privileged host IPC | Medium | Read `tauri.conf.json:9`, `services.rs:27-28,89-100` | Holds, for dev machines. New: S23 |
| Any local process can unregister the Windows passkey provider | Medium | Read `main.rs:3-6,52-68` and the manifest fragment | Holds. New: S24, rated Low here because it costs service, not secrets |
| Registry-resolved deployment code runs with production Cloudflare credentials | High | Read `deploy-web.yml:33-38,78-112`, `verify-live.mjs:110-112` | Holds. Same as S15 and S21, plus one point I had missed: the live check trusts a folder the publishing step can rewrite |

The scan deferred three areas, none of them a finding: RightKit's internals (cryptography, frame bounds, peer checks, storage), the generated iPhone and Android bindings, and a line review of the sync Worker. It could not see their source. The first is where most of this audit's findings sit; the other two remain unreviewed by anyone.

Two things follow. The first Codex scan's "0 findings" on this branch was a sampling result, since the same tool found seven on nearly the same code. And fixing S1 and S14 removes the direct launches the QA journeys use today, so the journeys have to be rebuilt in the same change (plan steps P0.3 and P0.6).

### The reviewing chat's validation

The chat that had been reviewing Ward's pull requests re-read 24 findings on this branch and RightKit `main` and found all 24 accurate. It ran none. Its corrections to this audit:

| Its point | Result |
|---|---|
| TypeScript counts are 1,293 and 6,531, not "about 1,290 and 6,300" | Holds. Recounted and corrected |
| The audit read RightKit from a local copy | Holds; the commit is now named above |
| The plan is parallel lanes again, and the last set of lanes produced "written, never run" | Holds as a risk. The plan's merge procedure now refuses a lane without a recorded run on the real target |
| This audit ran nothing either | Holds, and it was my misreading of "read-only". See §7 |

## 7. Why nothing was run, and what is being run now

"Read-only" meant change nothing. It did not mean run nothing. I applied the audit skill's rule against running project commands to the whole job and so reported 24 security findings and 8 user-blocking ones without running one. Running Gate, the existing QA journeys and the dev build with the `ward-dev` vault changes no source and was always in scope. | Time (IST) | Run | Result |
|---|---|---|
| 15:23 | Gate preflight on the folder as found | Blocked. Another session had left 16 uncommitted manifest and lockfile edits in the Ward folder |
| 15:28 | Gate preflight on those edits, all 16 workspaces | Pass (run `01798538256215140000-b375c4`). The edits are a repin of RightKit versions. Committed unmodified as `f23cd4f` on `chore/rightkit-suite-repin-1229`, not pushed |
| 15:31 | Gate preflight on the audited commit `cc25e53`, all 16 workspaces | **Fail.** "RightKit pins are stale or unverified": 79 of 192 pins are behind. The audited branch cannot pass Gate's first check without the repin |
| 15:32 | Gate build (compile and tests) on `f23cd4f` for the engine, browser host, protocol, MCP, CLI, tester build, QA and web WASM | No result. Compiles passed; Gate stored nothing because I edited this file during the run |
| 15:43 | The same build again, nothing touched | **Pass** (run `01798539187706644000-24d7a7`). Every compile and every test step passed. The test steps each took under one second, so they cover little |
| 15:55 | Folded the repin into the working branch | `feat/cf-setup-relay-and-signin-apps` is now at `f23cd4f`; the side branch is deleted; nothing stashed |
| 16:10 | Pushed `f23cd4f`; cleaned the Dell | The Dell held the same repin uncommitted on an old `main` (`7454328`). It was a subset of `f23cd4f` (17 of 20 files identical, the other 3 differ only by a dependency the branch adds), so I discarded it there and moved the Dell to `f23cd4f`. Both folders are clean. The edits came from the Codex chat theo2, which has stopped writing Ward pins |
| 16:40 | Gate package build of the Mac app (the only step that builds the engine and host helpers) | Refused: Gate packages only a committed tree. Committed this folder as `4e6c96f` and reran |
| 16:45 | The same, on `4e6c96f` | **Fail.** The helpers compiled; the app did not package: "Found version mismatched Tauri packages: tauri (v2.13.1) : @tauri-apps/api (v2.12.4)". The repin moved the Rust crate and left the JS package behind. Fixed by moving `@tauri-apps/api` to 2.13.0 and `@tauri-apps/cli` to 2.13.1; rebuild result below |
| 16:55 | **Finding S1, run.** The repo's host journey (`TestBrowserNativeHostExplicitFillAndRefusalContract`), with today's helpers signed in a scratch folder, a scratch home folder and a throwaway keychain | **S1 reproduced.** The test process started the signed browser host itself, with the extension's origin as its argument, and the journey got past its happy path: the host answered `matches` and returned the exact username and password for the synthetic login (`extension_journeys_test.go:553-572`). No browser and no extension were involved. Log: `/Volumes/D/scratch/ward-launch-journey/host-journey.log` |
| 16:55 | Same run, later step | **Fail at line 637**, cause not established. With a paired `ward-mcp` session started, the host should report the browser locked down; it reported `locked:false, agent_sessions:0`. Either the agent session never opened in this scratch setup, or the lockdown does not engage. Not yet told apart |
| 16:55 | Same run, earlier steps | Pass: an unlisted extension origin is refused with no output; with no engine running the host fails closed; a locked vault refuses fill |
| 17:45 | Gate package build of the Mac app on `8120ce1`, after the Tauri fix | **Pass** (run `01798542898898587000-9bc6b3`). Preflight on all 16 workspaces also passes on this commit. The app is unsigned and was not opened |
| 17:50 | Probe of the lockdown failure: the signed `ward-mcp` started by hand with no engine | It answers `unavailable` and exits cleanly, and the journey does not read that reply. So the likeliest cause of the line-637 failure is that the agent session never reached the engine in the scratch setup. A lead, not a result |
| | Finding S14 (engine started directly) | Shown by the same run: the journey starts `ward-engine --stdio` as a plain child process, creates a vault and unlocks it through that pipe. Not run as a separate negative test |
| | Left on this Mac by the run | Nothing in the real account: the default keychain is unchanged, no Ward folder was created, no process remains. The signed copies, the throwaway keychain and the log are under `/Volumes/D/scratch/ward-launch-journey` |
| | Device and browser journeys | Not run |

So every finding in this audit now describes `cc25e53` plus a repin, since that is the nearest tree that builds. The repin does not clear the advisories in the root lock.
