# Ward: implementation plan

29 December 2026. Built on [01-REPO-AUDIT.md](01-REPO-AUDIT.md) and [02-SUBSYSTEMS.md](02-SUBSYSTEMS.md). Screens are in [ward-mockups.html](ward-mockups.html); the journeys are in [ward-flow.html](ward-flow.html).

This is a plan. Nothing in it has been built, and no code was changed to write it. The architecture it builds is locked in [00-ARCHITECTURE.md](00-ARCHITECTURE.md), which wins where the two differ.

## Rules every step follows

1. **Logic lives in RightKit.** Each step names the RightKit crate that owns it. Ward holds screens, copy, configuration and thin binaries.
2. **No logic in TypeScript.** TypeScript draws React screens and loads the Rust (WASM in the browser, the engine on desktop). It does not decide, validate, store, fetch on its own account, or do cryptography. Each step lists the TypeScript it deletes. Step P1.9 adds a lint rule so this stops coming back.
3. **Settled decisions stand** (handover, decisions 1 to 19): the website is the front door, apps only sign in, the vault lives in the user's own Cloudflare account (Orthic runs an account service that holds logins and each vault's address, never contents or keys), fill is a deliberate click, QA uses the tester `ward-dev`, nothing is published without your word.
4. **A step is done when a recorded run on the real target shows it**, and a regression check at the lowest layer that reproduces the bug is in the register. Unit tests alone do not count.
5. **The work runs as parallel lanes with sub-agents**, set out below. The handover's priority holds: the web release is the critical path, and the safety fixes run beside it from the first day.

The questions this plan first asked are answered below, and the steps now follow those answers.

## Adrian's answers, 29 December 2026 (these override the table below and any step that disagrees)

| # | Answer, in substance | Effect on the plan |
|---|---|---|
| Q1 | No. An agent never sees a secret. It asks, Ward fills or makes the call | Tier 3 (reveal: `ward read`, `ward run --env` for agents) is removed. A server program receiving its own key in memory (Phase 7) is not an agent and stays |
| Q2 | If Adrian cannot get in without unlocking, an agent cannot either | No grant survives a lock on a personal vault. Unattended use on a server vault only: recommended, not yet answered |
| Q3 | Withdrawn. The web app is the standalone way in; the extension is part of the desktop app (decision 16 stands). The extension also shows items in its pop-up | P3.8 is dropped |
| Q4 | Yes, both kinds together. Review is by Daybreak, which Adrian uses; he cannot pay an outside firm and will apply to a security programme | Hybrid wrapping goes in the first format. "Outside review" in this plan now means the Daybreak review unless Adrian says otherwise |
| Q5 | Share links yes, for parity with 1Password. Emergency access dropped | P5.6 stays; P5.7 is dropped |
| Q6 | Not wanted. "Less work" means the OS shows its own passkey prompt in any app, and approving an agent request at the desktop | Push half of P6.4 is dropped; no Orthic-run service |
| Q7 | Not now. Adrian will run the Legion audit later; the priority is a working Ward he can post for contributors | P0.10 does not run the lens reviews |
| Host hands passwords to any local program (S1) | A bug. The user enters it, or approves a CLI request with PIN or biometrics | P0 fix, no ruling needed |
| Cloudflare setup | No pasting of tokens. Orthic may host a service on its own Cloudflare that stores user logins and the link from a login to that user's vault on their Cloudflare, nothing else | Supersedes the earlier "no relay". An Orthic account service is in scope: sign-in, and one-click Cloudflare setup through it. It must never hold vault contents or keys. Whether Cloudflare permits the sign-in flow for a third party is untested |
| Second browser (A4) | Two levels, as NordPass does: sign in to the account (email and password, or Google or Apple), then the master password unlocks the vault. Any browser. No Secret Key; an authenticator code may be offered. Orthic takes no responsibility for the master password | The Secret Key leaves the key derivation before the format is frozen. A4 is fixed by the account sign-in |
| Per-program access on a server | One server vault; each program has its own token that reads only the keys named for it | Phase 7 as designed; confirms unattended use on the server |
| Approving an agent's request from the phone when away | No push service in version 1. If remote approval is added, the phone pulls pending requests when the app is opened | P6.4 is pull-only; a wake-up ping can come later on the Orthic Worker |
| Recovery (R9) | Every recovery flow is gated on proving the Cloudflare account; a forgotten master password also needs one unwrap by a key the user holds | P1.10 |

The steps and lane tables below were rewritten on 29 December to match this table.

## Still open

Nothing is open. The two points raised on 29 December were ruled the same day (email route in R1; Gate's one-folder rule stays, in R8). The phone wake-up question is closed: no push service in version 1 (R3).

Two things only you can do: run Daybreak on the format (P2.5), and say yes on the day the Cloudflare connect app is made public.

## How the work runs: ten lanes at once

The phases below are the catalogue of steps. This section is how they are executed. Lanes run in parallel, each with its own agent, and no two lanes write the same file. Nothing here is a menu: every lane in wave 1 starts on the same go.

### Roles

| Role | Who | Does |
|---|---|---|
| Lead | Legion (the main agent) | Briefs each lane, merges one lane at a time, runs Gate once per merge, runs the journeys, reports to you |
| Lane writer | `legion:alchemist` | Writes one lane's code in its own worktree and returns evidence |
| Lane writer, high risk | `legion:alchemist-specialist` | Same, for lanes where a mistake would look right and be unsafe (L2, L4's host work, L8's grants) |
| Reviewer | `legion:oracle` | Reads each lane's branch against this plan before the lead merges it. Never the agent that wrote it |
| Design ruling | `legion:sage` | Settles the three open design choices below, once, before a lane reaches them |

### Lanes and what each one owns

A lane owns whole crates, never files inside a crate another lane is working in (R8). `rightkit-password-vault` belongs to L2 for wave 1 and passes to L9 when L2's P2.3 is merged. `rightkit-vault-engine` belongs to L4 throughout: L8 and L9 keep their logic in their own crates and L4 makes the engine-side wiring they ask for. The lead settles lockfiles at merge. A lane that needs a change in another lane's crate asks that lane; it does not make the edit.

Suite crates that other apps also use (`rightkit-tauri-shell`, `rightkit-autostart`, `rightkit-sidecar`, `rightkit-hotkeys`, `rightkit-app-lock`, `rightkit-credentials`, `rightkit-oauth`, `rightkit-notifications`, `rightkit-identity`, `rightkit-daemon`, `rightkit-pdf`, `rightkit-env`) are changed by the lane whose step names them, one lane at a time, and each change names and checks the other apps that consume the crate.

| Lane | Owns in RightKit | Owns in Ward | Machine |
|---|---|---|---|
| L1 Web | `rightkit-cloudflare-setup`, `rightkit-vault-wasm`, `packages/vault-web` | `web/` | Cloud |
| L2 Core format and sync client | `rightkit-password-vault` (whole crate, until P2.3 is merged); `rightkit-vault-sync` | none | Cloud |
| L3 Sync server and account service | `rightkit-vault-sync-server`, `rightkit-vault-sync-worker`; a new account-service crate | `deploy/` | Cloud |
| L4 Desktop, engine, extension | `rightkit-vault-engine` (whole crate); `rightkit-vault-native-host`; `packages/vault-extension-core`, `packages/vault-ui` | `src/`, `src-tauri/`, `extension/`, `crates/browser-host`, `crates/engine`, `crates/protocol` | Mac |
| L5 Apple | `rightkit-vault-provider`, `rightkit-vault-provider-ffi`, RightKitSwift | `apple/`, `crates/apple-ffi` | Mac, then a real iPhone |
| L6 Windows | none | `crates/win-passkey`, `packaging/windows` | Dell |
| L7 Android | `rightkit-android` | `android/`, `crates/android-ffi` | Mac, then a real phone |
| L8 Agents and servers | `rightkit-vault-agent`, `rightkit-vault-mcp`, `rightkit-vault-connectors`, `rightkit-vault-cli`, `rightkit-vault-ssh`, `rightkit-vault-workload`, `rightkit-owner-approvals` | `crates/cli`, `crates/mcp`, `crates/workload-broker`, `packaging/linux` | Mac; Linux in a cloud session |
| L9 Items and passkeys | `rightkit-password-vault` (whole crate, once L2 hands it over); `rightkit-vault-health`, `rightkit-vault-import`, `rightkit-email-alias`, `rightkit-passkeys` | none | Mac |
| L10 Assurance | A new test crate for the malicious-server suite | `qa-e2e/`, `docs/`, `.github/workflows/` | Mac |

### Wave 1: all ten start together

| Lane | Steps, in the lane's own order | Waits on another lane for |
|---|---|---|
| L1 | P1.1, P1.3, P1.4, P0.4, P1.6, P1.7, P1.9, then P1.5, P1.10 and P1.2 | L3 for the account service (P1.0) in P1.1 and P1.5, and the Worker upgrade in P1.2; L2 for the key derivation (P2.0) in P1.3 |
| L2 | P2.0, P0.5, P0.6 (S7), P2.1, P2.2, P2.3, the sync side of P1.5 and P1.10 | Nothing |
| L3 | P1.0 (the account service), P0.8, the Worker side of P1.2 | Nothing |
| L4 | P0.3, P0.6 (S14), P0.12, P3.1, P3.2, P3.3, P3.5, P3.6, then P3.4 and the Mac half of P3.7 | L3 for account sign-in (P1.0) in P3.6 |
| L5 | P4.1, P4.2, P4.3 | L2 for the lookup index (P0.5) before P4.2 is proven |
| L6 | The Windows half of P3.7, then P4.4 | Nothing |
| L7 | P4.5 | Nothing |
| L8 | P0.6 (S13), P6.1, P6.2, P6.3, P6.6, P6.7, P6.5, P7.1, P7.2 | L4 for engine wiring of P6.3 and P6.7 |
| L9 | P5.4, P4.6, the alias half of P5.3; then, once L2 hands over `rightkit-password-vault`, P5.1 and the generator half of P5.3 | L2 for the crate; L4 for engine wiring; L1, L4 and L5 draw the forms on their own surfaces |
| L10 | P7.0, P0.11, P0.2, P0.7, P0.9, P0.10, P2.4, P8.1, P8.3, and a run of finding S1 on the tester build with the synthetic `ward-dev` vault | Nothing |
| Lead | P0.1 on the first day; P1.8 once L1 hands back | L1, for P1.8 |

### Wave 2: after the format is frozen (P2.5)

These write new kinds of wrapped keys, so they wait for the freeze and nothing else.

| Lane | Steps |
|---|---|
| L2 | P5.8 |
| L3 | Server side of P5.6 and P6.4 |
| L4 | P5.2, P5.5, P4.7 |
| L5, L7 | Phone side of P6.4; P5.9 |
| L8 | P6.4, P7.3, P7.4, P7.5 |
| L9 | P5.6, P5.10, P5.11 |
| L10 | P8.2, P8.5 |
| You | P2.5 (submit to Daybreak), P8.4, P8.6 |

### Three design choices for `legion:sage`, settled before the lanes reach them

| Choice | Lane it unblocks |
|---|---|
| How the web page is held to one sync address when its page policy is a static file (S10) | L1, P0.4 |
| The access ticket and the Worker proof (R2): ticket format and lifetime, the challenge, how the signing key is derived and re-registered, attempt limits, and how recovery re-registers it | L3, L1, L2: P1.0, P2.0, P1.10 |

### How lanes come back together

1. Each lane works in its own cloud container or worktree, on its own checkout of Ward and of RightKit, on its own branch.
2. Cloud lanes build and test there against their own RightKit checkout. Mac lanes write in worktrees and take turns building through Gate in `/Volumes/D/claude/ward`; the Windows lane builds in `D:\claude\ward`. Gate's one-folder rule stays. No lane publishes or waits on a RightKit release.
3. A lane hands back as pull requests: one to RightKit, one to Ward where both change, each naming the other. With them: the test at the lowest layer that reproduces the bug, and what it could not check. A lane's own "pass" is a claim; it never marks a step done.
4. `legion:oracle` reviews each pull request against this plan and the lane's order.
5. Integration is the lead's: merge the RightKit pull requests in lane order, publish the changed crates once per round, repin Ward once, merge the Ward pull requests, run Gate in the repository's own folder, and remove the worktrees.
6. Journeys run on the merged build with `ward-dev`, never on a lane's branch. Journeys keep Ward's current `right-ctl` and `rightkit-qa-host` pair until the suite QA migration (`/Volumes/D/claude/.legion/plans/2026-12-29-suite-qa.md`, run by the qaboss chat) moves Ward. No lane adds a new use of `@rightkit/qa`, `rightkit-qa` or `qa-native`, and a problem with a QA change from that migration is raised with qaboss with evidence, not reverted.
7. A step is marked done only by the lead, after the lead has run its journey on the merged build and stored the output: the command, the commit, and what was seen against what was expected. No stored run, not done, whatever the lane or the reviewer reported. Commits, versions and green builds show that code exists; they are not evidence that it works.
8. The next lane does not merge until the journeys of the lane before it have run. Fifty minutes of writing followed by no runs is the failure this rule exists to stop.

### Critical path

Two lanes decide the dates: L1 with L3's account service (the web release) and L2 through the Daybreak review to the freeze. Everything else has slack behind them.

**Time.** Unmeasured. No comparable run exists. The first number comes from L1's first slice of P1.1.

---

## Phase 0: make what exists safe

No new features. Each row closes an audit finding.

| Step | What | RightKit home | TypeScript | Closes | Done when |
|---|---|---|---|---|---|
| P0.1 | Clear each advisory where it is: Ward's root `Cargo.lock` (`curve25519-dalek`, `serde_json`, `url`, `cookie`), and `web/wasm/Cargo.lock` and `qa-e2e/Cargo.lock` (`serde_json`). RightKit's own lock is already past all of them, so this is a lock update in Ward through Gate, not a RightKit release, unless a pinned crate holds a version back. Rebuild the WASM and record the versions inside each shipped artifact. Move Vite to 8.3.7 or later | Ward's three locks; RightKit only if a pin blocks | None | Scanner highs | Scanner pass shows no high advisory on any of the three locks; artifact versions recorded |
| P0.2 | Regression register version 2: add the six missing cases that survive the design change (sign-in window never answers, colon-delimited scopes, iPhone sync never started, session unlocked during setup, index never attached, no clean-up schedule). The two Secret Key cases retire with the Secret Key (P2.0). Merge the register to main. Start a RightKit register for the two RightKit bugs | Ward `qa-e2e/regressions`; RightKit register | None | Audit §3 | `legion regression replay` on main; browser and simulator journeys for the wiring bugs |
| P0.3 | Browser host: refuse a caller that is not a browser the user approved. Bind each extension install to the engine with a key made at pairing. Require a fresh user gesture token from the extension for every password release | `rightkit-vault-native-host`, `rightkit-vault-engine` | `packages/vault-extension-core/background.ts` passes the token; no rule in it | S1 | A test starts the host as a plain process with the extension's origin on its command line and is refused. The QA journeys that launch the host this way today are rebuilt to go through a real browser in the same change |
| P0.4 | Web session: lock rules apply from the moment keys exist (S3). Ask the browser for persistent storage (S18). Pin the sync address inside the Rust transport so a call to any other host is refused (S10). Today's code leaves setup unlocked on purpose so the only copy of the Secret Key is not lost; with the Secret Key gone (P2.0) that reason goes too | `rightkit-vault-wasm`, `rightkit-vault-sync` | Deletes the lock and phase logic in `packages/vault-web/src/session.ts` | S3, S10, S18 | Browser journey: idle during setup locks the tab; a forged sync address is refused |
| P0.5 | Format fixes that must land before the freeze: authenticate the KDF settings (S5); put revision flags inside the seal and add a vault-wide integrity value (S6); rotate the root key when a device is revoked (S8); attach the lookup index in production (S9) | `rightkit-password-vault`, `rightkit-vault-sync` | None | S5, S6, S8, S9 | Tests that tamper with each field fail closed; a revoked device's old root key opens nothing new |
| P0.6 | Owner checks: changing the master password asks for the current one (S7); approving an agent needs Touch ID, Hello or the password (S13); the engine accepts owner commands only after a one-use launch secret from the app that started it, checked inside the engine (S14) | `rightkit-password-vault`, `rightkit-vault-agent`, `rightkit-credentials` (`os_auth`), `rightkit-vault-engine` | None | S7, S13, S14 | Headless journeys for each refusal, including a direct `ward-engine --stdio` launch that can call nothing. QA reaches the engine through the dev entry point instead |
| P0.7 | Deploy job: install Wrangler from the reviewed lockfile and run it with `pnpm exec`; give the Cloudflare token to the publish step only, so it is absent during installs; re-run `web-dist-check.mjs` on the downloaded artifact before publishing, so every file, `_worker.js` included, is checked against the manifest. Run the live check in a separate job that holds no credentials and downloads the artifact afresh, so the publishing step cannot rewrite what the check expects. L1 corrects the comment in `verify-live.mjs` | Ward `.github/workflows/deploy-web.yml` | None | S15, S21 | Workflow diff; a run on a branch; a changed `_worker.js` in a test artifact stops the deploy |
| P0.8 | Server: compact the log so the 250 MB cap counts live data (S12) | `rightkit-vault-sync-server` | None | S12 | Integration test fills, compacts and continues |
| P0.9 | Correct the eleven documents that disagree with the code (audit §2, last table) | Ward `docs/` | None | Doc drift | Each row re-read against source |
| P0.10 | Store a Gate preflight and build result for the commit. The Legion lens audit is Adrian's to run later | Gate | None | No stored result | A stored pass for the commit |
| P0.11 | Record what ships: the exact RightKit versions Ward pins, the hash of the built WASM, and the live site's headers. Re-confirm every RightKit finding in the audit at those versions, since the audit read the newer local checkout | Ward `docs/security-review/` | None | Audit read the checkout, not the pins | A table: finding, pinned version, present or not |
| P0.12 | Development build: stop handing the privileged window to whatever answers on the fixed local port. Load the dev screens from a per-launch address with a one-use secret, or give the dev window a reduced set of commands | `rightkit-tauri-shell`; Ward `src-tauri/` | None | S23 | A hostile listener on port 5190 gets no host command |

## Phase 1: web release, all logic in Rust

This is the handover's first job. The branch `feat/cf-setup-relay-and-signin-apps` is the reference for screens and behaviour and is not merged.

| Step | What | RightKit home | TypeScript deleted | Closes | Done when |
|---|---|---|---|---|---|
| P1.0 | The Orthic account service, in Rust on a Worker in Orthic's Cloudflare. Sign-in by Google, Apple, Cloudflare (if its sign-in gives an identity; untested), or email and account password, with an authenticator code as an option. It stores `{account_id, login_identity, sync_worker_url}`; for the email route only, also a check value for the account password (hashed in the browser in Rust before it is sent) and the authenticator seed. Sign-up refuses an account password equal to the master password. A forgotten account password is reset by the Cloudflare proof (P1.10); the service sends no email. It issues the short-lived access ticket the user's Worker checks before serving sealed data. It also finishes the Cloudflare connect flow: Cloudflare's API answers no cross-site browser request (checked 29 December: a preflight to `api.cloudflare.com` returned no CORS headers), so the calls that create the Worker and database in the user's account are made from here, with the permission held in memory for that one setup and then dropped | A new account-service crate; `rightkit-oauth`, `rightkit-identity`, `rightkit-cloudflare-setup` | None; replaces the TypeScript relay | Adrian's answers on setup and sign-in | On a scratch account: sign up, connect, the vault exists in the user's account; a dump of the service's store shows a login and an address only |
| P1.1 | Cloudflare setup rebuilt on the crate Prana already uses, as a registered Cloudflare OAuth client (self-serve since June 2026; making it public is permanent and needs the domain verified, which is Adrian's to trigger). The user clicks Connect, consents on Cloudflare, and comes back: no token is created or pasted. OAuth with PKCE in Rust. Same-tab redirect, so no pop-up and no dependence on `window.opener`. State kept across the redirect by Rust, sealed. Resource creation goes through the account service (P1.0). Not yet proven: that every call setup needs accepts an OAuth permission | `rightkit-cloudflare-setup`, exposed through `rightkit-vault-wasm`; `rightkit-oauth` | Ward `web/src/onboarding/cf-popup-bridge.ts`, `setup-flow-logic.ts`, `cloudflare.ts`; the orchestration in `SetupFlow.tsx` and `SignUpFlow.tsx`. RightKit `packages/vault-web/src/cloudflare-setup.ts` | Handover 3.1; pop-up bug | The handover's three browser check scripts pass with the real `_headers` |
| P1.2 | Finish provisioning: set the clean-up schedule; upgrade a claimed Worker and run its migrations; measure CPU against the free limit and either trim or say plainly that the paid plan is needed. There is no paste-a-token route. The permission Cloudflare grants is used once to create the vault and then discarded; only the vault's address is kept | `rightkit-cloudflare-setup`, `rightkit-vault-sync-worker` | RightKit `packages/vault-web/src/cloudflare-setup-relay.ts` deleted; its job moves to the account service (P1.0) | S2, S11 | A scratch account shows the schedule; an old Worker upgrades; no Cloudflare permission is held after setup |
| P1.3 | Sign-up as one Rust state machine: account, master password with a strength check, recovery sheet, Cloudflare setup, first sync. The page asks "what state are we in" and draws it | `rightkit-vault-wasm` | RightKit `packages/vault-web/src/session.ts`, the logic in `store.ts`, `worker.ts` and `wasm.ts` down to loaders | The rule | Line count of logic in TypeScript for sign-up is zero by P1.9's lint |
| P1.4 | Recovery sheet: recovery code and sign-in address, with copy, print and a downloadable document, and plain words that a forgotten master password cannot be reset by anyone. The sheet survives a reload and a failed setup. Recovery code issued at web sign-up | `rightkit-password-vault` for content; `rightkit-pdf` composes the document (it can add text to a PDF; a from-scratch page needs checking), with a print layout fed by the same Rust data as the fallback | None new | A4 | Browser journey: fail setup, reload, the sheet is still there |
| P1.5 | Sign in on any browser: account sign-in (P1.0) finds the vault, then the master password unlocks it. Recovery code as the fallback for a forgotten master password | `rightkit-vault-sync`, `rightkit-vault-wasm` | RightKit `packages/vault-web/src/enroll/worker.ts`, `enroll/recovery-flow.ts`, `enroll/transport.ts` | A4 | A clean browser profile signs in and unlocks with the account and the master password alone |
| P1.10 | Recovery, gated on proving the Cloudflare account (R9). Lost login or authenticator: prove the account, bind a new one. Forgotten master password: prove the account, then one unwrap by an enrolled device's biometrics, a recovery passkey (WebAuthn PRF) or the recovery code, which is replaced after use. No root key that Cloudflare or Orthic could open is stored on either | `rightkit-password-vault`, `rightkit-vault-sync`, `rightkit-cloudflare-setup`, the account service | None | R9 | Browser journeys: rebind a login after losing it; reset a master password with each of the three unwraps; the recovery code works a second time after rotation; without any of the three the reset is refused |
| P1.6 | Web import switched on | `rightkit-vault-import` in WASM | None new | Import gap | Import a NordPass and a Bitwarden export as `ward-dev` |
| P1.7 | Background sync in the web vault on the Rust timer, with the 60-second poll | `rightkit-vault-sync` | Manual sync button logic | Sync gap | Edit on desktop appears in the browser without a click |
| P1.8 | The handover's merge gates, run and recorded | Gate | None | Handover §4 | Each gate pass, fail, blocked or not run, with evidence |
| P1.9 | Lint rule: in Ward `web/`, `src/` and `extension/`, and RightKit `packages/vault-*`, fail the build on `crypto.subtle`, `fetch`, `indexedDB`, `localStorage` or a state machine outside a short allowlist of loader files | RightKit lint (`packages/lint`), configured in Ward's `rightkit-lint.json` | Enforces all of the above | "This keeps coming back" | The rule fails on today's branch and passes after P1.1 to P1.5. It is a ratchet that stops logic coming back; the proof that logic moved is the journeys in P1.4, P1.5 and P1.8 |

## Phase 2: freeze the format and get it reviewed

Nothing that writes a new kind of wrapped key ships before this (sharing, phone approvals, servers).

| Step | What | RightKit home | Closes | Done when |
|---|---|---|---|---|
| P2.0 | Key derivation without a Secret Key: the account root key comes from the master password through Argon2id alone. A strength floor on the master password, checked in Rust at sign-up and on change, since the password is now the only thing between a copied vault and its contents. Argon2id's output is split by HKDF-SHA-256 into the vault-opening key, which stays on the device, and an Ed25519 signing key whose public half is registered on the user's Worker. An account ticket alone fetches only the salt and a challenge. The Worker serves sealed data only with a ticket (or an enrolled device's session) and a valid signature over the challenge from that signing key (or an enrolled device's key). The Worker never reveals the public half and limits failed attempts. A master password change re-registers the key; the recovery routes in P1.10 re-register it too | `rightkit-password-vault` (`keys.rs`), `rightkit-vault-sync`, `rightkit-vault-sync-server` | Adrian's answer on A4 | Vectors for the new derivation; a weak password is refused; a fetch with a valid ticket and no signature gets the salt and nothing else; repeated bad signatures are throttled |
| P2.1 | A suite identifier in every wrap, roster entry, signature and KDF header, bound into the authenticated data. Unknown identifiers are refused. No fallback | `rightkit-password-vault`, `rightkit-vault-sync` | Standards gap | Test vectors; a downgrade test |
| P2.2 | Replace the three bespoke wraps (collection key, enrolment, workload share) with one HPKE profile using X25519 with ML-KEM-768. Pin exact crate versions. Run the published test vectors natively and in WASM. If the review rejects the crates, ship HPKE with X25519 and state the gap | `rightkit-password-vault`, `rightkit-vault-sync`, `rightkit-vault-workload` | Harvest-now gap | Vectors pass on Mac, Windows, WASM, iOS, Android |
| P2.3 | Settle the other three reviewer questions: Unicode normalisation of passwords, attachment chunk binding, padding of item bodies | `rightkit-password-vault` | S20 | Reviewer's written answer; tests |
| P2.4 | Write the white paper. Build a malicious-server test suite: rollback, fork, key substitution, KDF downgrade, metadata tamper, replayed enrolment | `rightkit-vault-sync` tests; Ward `docs/security-review/` | Assurance gap | Suite runs in Gate; each attack is refused |
| P2.5 | Review by Daybreak together with the malicious-server suite (P2.4); fix what they find; freeze version 1. Neither wave 2 nor launch waits on a paid firm (R6) | All of the above | Decision on freeze | The review's report; four yes or no answers recorded. **Yours:** submit it, and apply to a security programme |

## Phase 3: desktop and extension

| Step | What | RightKit home | TypeScript | Closes | Done when |
|---|---|---|---|---|---|
| P3.1 | Background mode: menu-bar and tray presence, start at login, the engine outlives the window, lock on sleep | `rightkit-tauri-shell`, `rightkit-autostart`, `rightkit-sidecar`, `rightkit-app-lock` | None | A5; decision 16 | Journey: close the window, fill in the browser still works |
| P3.2 | Popup that unlocks (Touch ID or Hello through the app), searches, shows, reveals, copies, edits and generates | `rightkit-vault-engine` for every decision; screens in `packages/vault-ui` | `packages/vault-extension-core/background.ts` reduced to message passing | A6; decision 17 | Installed-extension journey on Chrome with signed binaries |
| P3.3 | Save and update prompts after sign-in; one-time-code fill; a keyboard shortcut for fill. Match, save and "never for this site" rules in Rust | `rightkit-vault-engine` | `extension/src/content.ts` keeps DOM reading only | A6; parity item one | Journeys: new login saved; changed password offered as update |
| P3.4 | In-page prompts drawn so a page cannot cover, restyle or click them. Firefox and Safari builds | `packages/vault-extension-core` (drawing only) | Kept thin | Clickjacking class; reach | The published attack pages fail against Ward; journeys on Firefox and Safari |
| P3.5 | Quick access system-wide on Mac and Windows with a shortcut the user picks; later, auto-type into the front window | `rightkit-hotkeys`, `rightkit-vault-engine` | None | Desktop gap | Journey on both |
| P3.6 | Desktop sign-in with the account and the master password, beside pairing and restore | `rightkit-vault-sync` | None | Desktop gap | Fresh Mac, no other device, signs in |
| P3.7 | Packaging: signed and notarised Mac build with the Touch ID entitlement checked; Windows MSIX (needed for P4.4) beside the installer; Linux package | RightKit release tools | None | S17 | Installed builds unlock with Touch ID and Hello |

## Phase 4: OS integration

Goal: whenever an operating system asks for a credential, Ward can unlock, fill, create, save and update inside that prompt.

| Step | What | RightKit home | Closes | Done when |
|---|---|---|---|---|
| P4.1 | iPhone base: keep the root key received at pairing; finish recovery; start sync; run the idle check | `rightkit-vault-provider-ffi`, `rightkit-vault-sync`, RightKitSwift | A1, A2, S19 | A real iPhone pairs, syncs and locks |
| P4.2 | iOS and macOS AutoFill extension that writes: passkey creation, password save and generate (iOS 26.2), one-time codes and text insert (iOS 18), automatic passkey upgrade, signals, identity store kept current. Unlock with Face ID or Touch ID and a passcode fallback. Stay inside the extension's memory limit by unlocking with the hardware key | `rightkit-vault-provider`, `rightkit-passkeys`, RightKitSwift | A3, S16 | On a phone: create a passkey on a test site, save a password, fill a code, all without opening the app |
| P4.3 | macOS: embed the extension in the shipped app with its entitlement and profiles | RightKit release tools; Ward `apple/project.yml` | A7 | Safari on a Mac offers Ward |
| P4.4 | Windows: package the passkey provider, register it, verify with Hello, sync the credential list to the OS, add PRF where the OS allows. Confirm another process cannot use the Hello-gated key. Take `--unregister` off the public command alias, or require Windows Hello for it | Ward `crates/win-passkey`, `rightkit-passkeys`, `rightkit-credentials` | Windows gap; S24 | Windows 11: create and use a passkey through the system prompt |
| P4.5 | Android: create the vault; Credential Manager provider and Autofill service; fill the privileged-browser list; unlock with biometrics or the device credential | `rightkit-android`, `rightkit-vault-provider-ffi` | A8 | A real phone: password and passkey in Chrome and in an app |
| P4.6 | Passkey depth: PRF and largeBlob through every provider; correct backup flags; a registered AAGUID; room for ML-DSA keys; credential exchange in both directions | `rightkit-passkeys`, `rightkit-vault-import` | Passkey gaps | A conformance run; a transfer to and from another manager |
| P4.7 | Linux: extension and desktop app; unlock through the system's own prompt. No OS passkey provider exists to plug into, so none is claimed | `rightkit-credentials` | Reach | Journey on one distribution |

## Phase 5: item types and parity features

| Step | What | RightKit home | Closes | Done when |
|---|---|---|---|---|
| P5.1 | Editors for every item type on web, desktop and phone, generated from the Rust templates. Cards. Identities with several addresses. Custom fields. New types: crypto wallet, medical record, user-defined. Enpass importer; keep 1PUX attachments | `rightkit-password-vault` (`template.rs`), `rightkit-vault-import` | Item gap | Each type created, edited and synced as `ward-dev` |
| P5.2 | Organisation: type, tag and folder filters; favourites; archive; bulk actions; password history; conflict screen; encrypted export and restore; adjustable trash period | `rightkit-password-vault`, `rightkit-vault-engine` | Screens gap | Journeys |
| P5.3 | Generator: PINs, per-site rules, usernames. Email aliases through the user's own SimpleLogin, Addy.io or Fastmail key | `rightkit-password-vault`, `rightkit-email-alias` | Parity | Alias made and saved with a login |
| P5.4 | Check-up screen: weak, reused, old, two-factor available. Breach check by hash prefix. Optional email breach watch | `rightkit-vault-health` | Parity | Known-breached test password flagged |
| P5.5 | Card and address fill in the extension and the OS providers | `rightkit-vault-engine`, `rightkit-vault-provider` | Parity | Checkout form filled on a test page |
| P5.6 | Share one item by link: sealed to a key carried in the link's fragment, stored on the user's Worker, expiry from one hour to thirty days, view limit, and an option to lock the link to the first device that opens it (as Keeper does). | `rightkit-vault-sync`, `rightkit-vault-sync-server` | Parity | Link opens once in a clean browser, then expires |
| P5.8 | Shared vaults for a family: collection keys wrapped to other accounts | `rightkit-password-vault`, `rightkit-vault-sync` | Parity | Two accounts, one shared collection |
| P5.9 | Unlock choices: PIN, adjustable auto-lock, Apple Watch | `rightkit-app-lock`, `rightkit-credentials` | Parity | Journeys |
| P5.10 | Travel mode screen | `rightkit-password-vault` | Parity | Marked collections vanish and return |
| P5.11 | Documents with an expiry date and a reminder worked out on the device | `rightkit-password-vault`, `rightkit-notifications` | Parity | Reminder fires for a test passport |

## Phase 6: agents

The answer to "how does Muse pull a password without me stepping in every time". Muse does not hold a key to the vault. It has its own registered identity and asks for a **grant**: one item, one kind of use, one destination, a time limit and a use count. You approve the grant once, with Touch ID, Hello or your phone. Muse then works without prompts until the grant runs out or you revoke it.

### Two tiers, set per item. The default is "not visible to agents". An agent never receives a secret's value

| Tier | What the agent gets | Fits | What a hijacked agent could do |
|---|---|---|---|
| 1. Use, never see | Ward makes the call. Typed connectors (today), a local proxy that adds the credential to requests for one host, SSH signing, browser fill in a separate agent profile, or an owner-registered command that the engine launches | APIs, SSH, sites | Misuse the allowed action until the grant ends |
| 2. Short-lived token | Ward mints a narrow token from the stored credential (GitHub App installation token, AWS STS, OAuth refresh, database lease) | Cloud and developer services | Use that token until it expires, at most an hour |

Nothing is revealed to an agent. A password with no API behind it is used by fill: the agent asks Ward to put it in a named field, in the browser or a form, and gets back only "done".

### Commands

```text
ward agent register muse [--os-user muse-svc]     key pair made; you approve once
ward agent list | revoke muse
ward request --agent muse --needs ITEM:USE@HOST ... --reason "..." [--wait]
ward grant list | show ID | revoke ID | revoke --all
ward proxy --grant ID                             prints a local address (tier 1)
ward token ITEM --grant ID                        tier 2
ward run PROFILE --grant ID                       tier 1, pinned command
ward fill ITEM --grant ID --target FIELD          tier 1, value never returned
ward log [--verify]
```

An agent can ask. Only the Ward app or the paired phone can approve. There is no `--yes`. There is no search: an item the agent may not see answers the same as one that does not exist.

### Defaults

| Setting | Tier 1 | Tier 2 |
|---|---|---|
| Grant length | 8 hours | 8 hours; each token 1 hour or less |
| Uses | 200 | 50 |
| Prompt | Once; writes prompt again | Once |
| When Ward locks | Stopped. If you cannot get in without unlocking, neither can an agent | Stopped |

Five denials or unexpected destinations suspend the agent.

### Steps

| Step | What | RightKit home | Closes | Done when |
|---|---|---|---|---|
| P6.1 | Agent registration: a key pair per agent; each request signed; checked against the caller's code signature and OS user (Mac audit token, Windows pipe client, Linux socket peer). Option to run the agent as its own OS user, which is the only strong boundary | `rightkit-vault-agent`, `rightkit-identity` | S4 | Two agents under one user cannot use each other's grants |
| P6.2 | Grants version 2: item, field, tier, actions, host, method, path, command hash, start, end, idle limit, uses, reason, approval signature. Revoke one grant. Changing the item's destination voids its grants. Approval prompt shows checked facts apart from the agent's stated reason, with a matching code and Deny as the default | `rightkit-vault-agent`, `rightkit-owner-approvals`, `rightkit-approvals` | S13; 24-hour ceiling | Mockups D3 and D4 running; journeys for approve, deny, revoke, expire |
| P6.3 | The `ward` commands above. RightKit's CLI already has `read`, `run` and `inject`; `read` stays owner-only and is never reachable through a grant, and the engine's owner-only gate becomes a grant check for the rest | `rightkit-vault-cli`, `rightkit-vault-engine`; Ward `crates/cli` | No shell entry | Muse, as `ward-dev`, opens a pull request through a grant with no prompt after the first |
| P6.4 | Approve from the phone: the engine posts a sealed request to the user's Worker; the phone shows it, checks Face ID, signs the grant with its hardware key. Expires in ten minutes; silence is a no. Version 1 has no push service (R3): the phone pulls pending requests from the user's Worker when the app is opened | `rightkit-owner-approvals`, `rightkit-vault-sync-server`, `rightkit-notifications`; check whether `rightkit-relay-worker` already fits | Away-from-desk gap | Mockup I5 on a real phone |
| P6.5 | Tier 1 proxy (loopback, one host, never follows a redirect to another host, strips echoed credentials). Tier 2 minting, starting with GitHub. Fill into a named field without returning the value | `rightkit-vault-connectors`, `rightkit-vault-agent`, `rightkit-vault-cli` | Legacy-password gap | A proxy test with a redirect to another host is refused; a fill returns no secret in any reply or log |
| P6.6 | MCP server brought to the July 2026 specification: tool descriptions pinned by hash, secrets never asked for through a form, the two stub tools finished or removed | `rightkit-vault-mcp` | Stubs | Conformance run |
| P6.7 | A system SSH agent, signature-only and owner-approved, as decision D9 already allows | `rightkit-vault-ssh` | KeePassXC parity | `ssh -T` to a test host signs through Ward |

**What I cannot promise.** Fill hides the value from the agent, not from the page or program it is filled into. No local check reliably stops other software running as you. Where that matters, run the agent as its own OS user (P6.1).

## Phase 7: servers

For the Headspace `.env` files.

### This week, with no Ward (P7.0)

1. For each service, move its secrets out of `.env` into systemd credentials: `systemd-creds encrypt` seals each value to the machine (to its TPM if it has one), and `LoadCredentialEncrypted=` in the unit hands the service a file only that unit can read, in memory, for as long as it runs.
2. Run each service as its own user.
3. Delete the `.env` files, then rotate every key that was in them. They have been on disk in the clear and in backups.

This removes the plain file at rest. It does not give you rotation from your phone, an audit trail, or one place to manage keys. Ward adds those.

### Ward on a server

| Step | What | RightKit home | Done when |
|---|---|---|---|
| P7.1 | `wardd`: the workload broker packaged for Linux. `wardd enroll` pairs the server as a device of its own with one server vault. Each program on the server gets its own token, bound to the OS user it runs as, that reads only the keys named for it; a token copied to another user reads nothing. It runs unattended, since nobody is there to unlock it after a reboot. Its machine key lives in the TPM, else in systemd's host key, else in a root-only file; on Mac and Windows, in the Keychain or DPAPI. The broker runs as its own OS user, apart from the agents and services it serves, and refuses to start if they can read its state folder | `rightkit-vault-workload`, `rightkit-daemon` (to admit a second user on the socket); Ward `crates/workload-broker` | A fresh server enrols from the desktop app; three programs each read their own keys and are refused each other's; an agent running as another user cannot read the key or the vault (S22) |
| P7.2 | Delivery through systemd: `LoadCredential=stripe_key:/run/ward/creds.sock`. The socket is root-only and `wardd` answers only systemd. The service reads a file in memory; no secret is written to disk | `rightkit-vault-workload` | A unit starts with its secret and no `.env` exists |
| P7.3 | `.env.ward`: the same file shape with references instead of values (`STRIPE_KEY=ward://prod/stripe/secret_key`). Safe to commit. `ward run --env-file .env.ward -- node server.js` resolves it at start for programs that only read the environment. For server programs under their own token (P7.1) only; not offered to agents | `rightkit-vault-cli`, `rightkit-env` | Headspace runs from `.env.ward` |
| P7.4 | Containers: secrets as files on a memory disk for Compose and Kubernetes | `rightkit-vault-workload` | A Compose service reads its secret from `/run/secrets` |
| P7.5 | Rotation: `wardd` polls, and when a secret changes it restarts the units that use it. A log of every fetch kept off the box, in the vault's own signed log | `rightkit-vault-workload`, `rightkit-vault-sync` | Change a key on the phone; the service restarts with it; the log shows the fetch |

**The limit.** Root on the server, and the program that uses the secret, can always read it. Ward removes the file at rest, the long-lived copy and silent use. It does not make a compromised server safe.

## Phase 8: assurance and release

| Step | What | Home | Done when |
|---|---|---|---|
| P8.1 | Reproducible builds, a software bill of materials and build provenance for every shipped binary | Gate, RightKit release tools | A second machine rebuilds the same bytes |
| P8.2 | Publish the Daybreak report; a disclosure address; a paid outside audit and a bounty only if a security programme or funding makes them possible | **Yours:** money and outsiders | Report public |
| P8.3 | A public page of exact claims: what the server sees, what is and is not post-quantum, what has and has not been audited | Ward `docs/`, website copy | Page reviewed against the code |
| P8.4 | Name check. Several projects ship a `ward` binary; `ward` and `ward-cli` are taken on crates.io and npm; `ward-mcp` is free. Decide the binary and package names and run a trademark search | **Yours:** outsiders | Names reserved |
| P8.5 | Device journeys on every platform with `ward-dev` before any release | RightKit QA | Each journey pass, fail, blocked or not run, with evidence |
| P8.6 | If Ward is ever sold, review the EU Cyber Resilience Act duties that start 11 December 2027 | You | Decision recorded |

---

## TypeScript that goes, and where its job moves

| File | Non-blank lines, whole file | Moves to | Step |
|---|---|---|---|
| Ward `web/src/onboarding/SetupFlow.tsx` (orchestration) | 353 | `rightkit-cloudflare-setup` through WASM; the screen stays | P1.1 |
| Ward `web/src/onboarding/SignUpFlow.tsx` (sequencing) | 348 | `rightkit-vault-wasm` state machine; the screen stays | P1.3 |
| Ward `web/src/onboarding/cf-popup-bridge.ts` | 266 | Deleted. Same-tab redirect needs no bridge | P1.1 |
| Ward `web/src/onboarding/setup-flow-logic.ts` | 223 | `rightkit-cloudflare-setup` | P1.1 |
| Ward `web/src/onboarding/cloudflare.ts` | 103 | `rightkit-cloudflare-setup` | P1.1 |
| RightKit `packages/vault-web/src/cloudflare-setup.ts` | 1,029 | `rightkit-cloudflare-setup` | P1.1 |
| RightKit `packages/vault-web/src/cloudflare-setup-relay.ts` | 181 | Deleted; the account service (Rust, P1.0) takes its job | P1.2 |
| RightKit `packages/vault-web/src/enroll/worker.ts` | 494 | `rightkit-vault-sync`, `rightkit-vault-wasm` | P1.5 |
| RightKit `packages/vault-web/src/enroll/recovery-flow.ts` | 213 | `rightkit-vault-sync` | P1.5 |
| RightKit `packages/vault-web/src/session.ts` | 240 | `rightkit-vault-wasm` | P0.4, P1.3 |
| RightKit `packages/vault-web/src/store.ts` | 388 | `rightkit-vault-wasm`; a thin IndexedDB adapter stays | P1.3 |
| RightKit `packages/vault-web/src/enroll/transport.ts` | 180 | `rightkit-vault-sync` | P1.5 |
| RightKit `packages/vault-web/src/worker.ts`, `wasm.ts` | 932 | Loaders only | P1.3 |
| RightKit `packages/vault-extension-core/background.ts` | not counted | `rightkit-vault-engine`; message passing stays | P0.3, P3.2 |

After Phase 1, P1.9's lint rule holds the line. The counts are whole files, so they are an upper bound where a file also holds screen code. Thin adapters for browser APIs that Rust cannot call directly stay, and are named in the lint allowlist.

## What this plan does not do

- It does not reopen decisions 1 to 19. Adrian's answers of 29 December add an Orthic account service and remove the Secret Key.
- It does not let an agent read a secret, offer emergency access, or run the extension without the desktop app.
- It does not add a bundled VPN, virtual cards, enterprise directory sync, or automatic password change on sites.
- It does not claim FIPS validation, now or later, while XChaCha20-Poly1305 and Argon2id are in use.
- It gives no dates. The first measured slice of P1.1 will give the first one.
