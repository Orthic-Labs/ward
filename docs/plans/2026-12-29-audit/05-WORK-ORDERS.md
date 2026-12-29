# Ward: lane work orders

29 December 2026. One order per lane, written to be handed to an agent as it stands. Steps are defined in [03-IMPLEMENTATION-PLAN.md](03-IMPLEMENTATION-PLAN.md); each order names its own. Findings (A1 to A8, S1 to S24) are in [01-REPO-AUDIT.md](01-REPO-AUDIT.md). Screens are in [ward-mockups.html](ward-mockups.html).

Nothing here has started. Wave 1 starts on Adrian's word, all ten lanes together. The architecture these orders build is locked in [00-ARCHITECTURE.md](00-ARCHITECTURE.md); where an order and that file differ, that file wins.

## How a lane works

- **Its own place.** A cloud container or a worktree, with its own checkout of Ward and of RightKit, on its own branch.
- **Local builds against local RightKit.** The lane points Ward at its RightKit checkout and builds and tests there. It does not wait for a RightKit release and publishes nothing. The pointer to the local checkout never goes into a pull request.
- **One crate, one lane.** No lane edits a Rust crate another lane holds. The two shared crates are handled this way: `rightkit-password-vault` is L2's until L2's P2.3 is merged, then L9's. `rightkit-vault-engine` is L4's throughout; L8 and L9 keep logic in their own crates and send L4 the engine-side wiring they need.
- **Hand back as pull requests.** One to RightKit, one to Ward where both change, each naming the other.
- **Integration is the lead's.** Merge RightKit in lane order, publish once per round, repin Ward once, merge Ward, run Gate in the repository's own folder, run the journeys on real targets.
- **Mac lanes (L4, L5, L7, L8, L10).** Write in a worktree. Build only through Gate in `/Volumes/D/claude/ward`, one lane at a time; the lead keeps the queue. Gate's one-folder rule stays and Gate is not changed (R8).
- **Windows lane (L6).** Alone on the Dell: build in `D:\claude\ward`.

## Rules in every order

1. **Logic lives in RightKit, in Rust.** No logic in TypeScript: it draws screens and loads the Rust. Name the TypeScript your step deletes.
2. **Stay in your files.** You own what your order lists and nothing else. If you need a change in another lane's file, ask the lead; do not make it.
3. **On the Mac and the Dell, Rust and Go only through Gate**, never raw `cargo`. In a cloud container, build in the checkout you were given. `pnpm exec`, never `npm` or `npx`.
4. **Your build proves your lane to you, not to Adrian.** The lead builds the merged tree and runs the journeys.
5. **You never mark a step done.** Return the diff, a test at the lowest layer that reproduces the bug, and a list of what you could not check. The lead runs the journey on the merged build and records it.
6. **Test with made-up data and the tester `ward-dev` only.** Never a real vault, never real credentials. Never print or inspect a credential.
7. **Nothing is published, deployed or made public** by a lane.
8. **Each commit has a body:** the problem, the change, the checks, and the step it follows.
9. **A reviewer (`legion:oracle`) that did not write the lane** reads the branch against this order before the lead merges it.

## L1: Web

- **Role:** `legion:alchemist`
- **Machine:** Cloud container
- **Owns in RightKit:** `rightkit-cloudflare-setup`, `rightkit-vault-wasm`, `packages/vault-web`
- **Owns in Ward:** `web/`
- **Wave 1 steps, in order:** P1.1, P1.3, P1.4, P0.4, P1.6, P1.7, P1.9, then P1.5, P1.10 and P1.2
- **Wave 2 steps (after the format freeze, P2.5):** none
- **Waits on:** L3 for the account service (P1.0) before P1.1 and P1.5 can be proven, and for the Worker upgrade in P1.2. L2 for the key derivation (P2.0) before P1.3 is final. Start P1.3, P1.4, P1.6, P1.7 and P1.9 without waiting.

**Adrian's words this lane answers to:**

- "The user should be able to create an account, create a vault, sign in to set it up on Cloudflare, and access the vault at any time from the web page, from the web, from the browser."
- "no pasting, we have to figure this out."
- "any browser should be bale to acess the account and vauilt. it's what makes this a good ux"
- "all business logic goes into rightkit ... as well as no typecript. this keeps coming back"

**What to know.** The branch `feat/cf-setup-relay-and-signin-apps` is the reference for screens and behaviour. Keep its screens; move its logic to Rust. Design out the pop-up: same-tab redirect. No paste-a-token route. No Secret Key anywhere in the screens or copy.

**The lead will run, on the merged build, before any step is called done:** A clean browser profile: sign up, connect Cloudflare with no pasting, reach the vault; a second clean profile signs in with the account and master password alone. The handover's three browser check scripts, with the real `_headers`.

## L2: Core format and sync client

- **Role:** `legion:alchemist-specialist`
- **Machine:** Cloud container
- **Owns in RightKit:** `rightkit-password-vault` (the whole crate, until P2.3 is merged; then it passes to L9); `rightkit-vault-sync`
- **Owns in Ward:** none
- **Wave 1 steps, in order:** P2.0, P0.5, P0.6 (S7), P2.1, P2.2, P2.3, the sync side of P1.5 and P1.10
- **Wave 2 steps (after the format freeze, P2.5):** P5.8
- **Waits on:** Nothing. L1, L4, L5 and L7 wait on you for P2.0 and P0.5: land those two first.

**Adrian's words this lane answers to:**

- "no signing key imo ... any browser should be bale to acess the account and vauilt"
- "ok about q4, 2 kinds is the way to go."
- "now we cna't take responsibility for people's passwords"

**What to know.** The Secret Key leaves the key derivation. The master password is then the only thing protecting a copied vault, so the strength floor in P2.0 is not optional. Argon2id's output is split by HKDF into the vault-opening key and a signing key the user's Worker checks before it serves sealed data (R2); the Worker must never reveal the registered public half. Hybrid wrapping (X25519 with ML-KEM-768) goes in the first format. The format is not frozen until the Daybreak review (P2.5): you do not freeze it.

**The lead will run, on the merged build, before any step is called done:** Test vectors for the new derivation and each wrap, native and WASM; tamper tests for S5, S6, S8, S9 that fail closed; a weak master password refused.

## L3: Sync server and account service

- **Role:** `legion:alchemist-specialist`
- **Machine:** Cloud container
- **Owns in RightKit:** `rightkit-vault-sync-server`, `rightkit-vault-sync-worker`; a new crate for the account service
- **Owns in Ward:** `deploy/`
- **Wave 1 steps, in order:** P1.0, P0.8, the Worker side of P1.2
- **Wave 2 steps (after the format freeze, P2.5):** Server side of P5.6 and P6.4
- **Waits on:** `legion:sage` for the access ticket and the Worker proof (R2) before P1.0 is written.

**Adrian's words this lane answers to:**

- "whether it is us hosting something on our cloudflare, we can also store user logins, nothing else, that links their account with their master vault/ cf"
- "login to the web app first via email/pw or google/ apple oauth we will configure, then master pw to unlock the vault"
- "we could offer 2fa like authenticator if needed"

**What to know.** The account service stores `{account_id, login_identity, sync_worker_url}`, and for the email route only a check value for the account password (hashed in the browser before it is sent) and the authenticator seed. It sends no email. It never stores vault contents, the master password, any key, or a standing Cloudflare permission: the forwarder is stateless and the permission from the connect flow is revoked when setup ends. It also gates recovery on proving the Cloudflare account (R9, P1.10). It is Rust on a Worker; no logic in TypeScript. Deploying it to Orthic's Cloudflare, and making the connect flow public, are Adrian's to trigger.

**The lead will run, on the merged build, before any step is called done:** On a scratch Cloudflare account: sign up, connect, a Worker and database exist in the user's account, the service's own store holds a login and an address and nothing else (dump it and show it). A fetch with a valid ticket and no master-password signature gets the salt and nothing else.

## L4: Desktop, engine, extension

- **Role:** legion:alchemist-specialist for the host and engine (P0.3, P0.6); legion:alchemist for the rest
- **Machine:** Mac
- **Owns in RightKit:** `rightkit-vault-engine` (the whole crate; you make the engine-side wiring L8 and L9 ask for); `rightkit-vault-native-host`; `packages/vault-extension-core`, `packages/vault-ui`
- **Owns in Ward:** `src/`, `src-tauri/`, `extension/`, `crates/browser-host`, `crates/engine`, `crates/protocol`
- **Wave 1 steps, in order:** P0.3, P0.6 (S14), P0.12, P3.1, P3.2, P3.3, P3.5, P3.6, then P3.4 and the Mac half of P3.7
- **Wave 2 steps (after the format freeze, P2.5):** P5.2, P5.5, P4.7
- **Waits on:** L3 for account sign-in (P1.0) in P3.6.

**Adrian's words this lane answers to:**

- "The extension and the app on the desktop are one thing, and the extension is an extension of the desktop app that lets the user input passwords into the browser and also does like autofill ... It also lets the user look at passwords inside the extension without opening the app or the web app."
- "It would be super stupid if we let any host query any password. No. The user either enters their password, or if the CLI requests it, they have to authorize via PIN or whatever."
- "on the desktop, no matter which app I am in, if it asks for a passkey, I should be able for the OS to trigger a board instead of showing me a QR code"

**What to know.** P0.3 first: finding S1 was reproduced on built binaries on 29 December (a program started the host directly and got a username and password). The extension never works without the desktop app. Fill is a deliberate click. The QA journeys that launch the host as a plain process are rebuilt in the same change; raise QA-harness problems with the qaboss chat, do not revert its changes.

**The lead will run, on the merged build, before any step is called done:** The S1 journey now refused; a direct `ward-engine --stdio` launch can call nothing; close the window and fill still works; the pop-up unlocks, searches and shows an item on Chrome with signed binaries.

## L5: Apple

- **Role:** `legion:alchemist`
- **Machine:** Mac, then a real iPhone
- **Owns in RightKit:** `rightkit-vault-provider`, `rightkit-vault-provider-ffi`, RightKitSwift
- **Owns in Ward:** `apple/`, `crates/apple-ffi`
- **Wave 1 steps, in order:** P4.1, P4.2, P4.3
- **Wave 2 steps (after the format freeze, P2.5):** Phone side of P6.4; P5.9
- **Waits on:** L2 for the lookup index (P0.5) before P4.2 is proven.

**Adrian's words this lane answers to:**

- "It must use native passkeys, including ... Mac Touch ID, Face ID, PIN, iOS Touch ID, Face ID"
- "Every time the OS triggers it, it has to be usable, so integration with the OS across every platform is required."
- "Then the desktop app maintains a local database on iPhone, and so on."

**What to know.** Today the iPhone never starts sync and pairing stops short of a vault (A1, A2). Fix those before the AutoFill extension. A real iPhone is needed for the final proof; the simulator proves less, so say which was used.

**The lead will run, on the merged build, before any step is called done:** A real iPhone pairs, syncs and locks; on the phone, a passkey is created on a test site and a password saved without opening the app; Safari on the Mac offers Ward.

## L6: Windows

- **Role:** `legion:alchemist`
- **Machine:** Dell
- **Owns in RightKit:** none
- **Owns in Ward:** `crates/win-passkey`, `packaging/windows`
- **Wave 1 steps, in order:** The Windows half of P3.7, then P4.4
- **Wave 2 steps (after the format freeze, P2.5):** none
- **Waits on:** Nothing.

**Adrian's words this lane answers to:**

- "It must use native passkeys, including Windows Hello"
- "if it asks for a passkey, I should be able for the OS to trigger a board instead of showing me a QR code"

**What to know.** Work on the Dell through `win "<cmd>"`, in `D:\claude\ward`. Sign with `right-release sign-windows`. Take `--unregister` off the public alias or put Windows Hello in front of it (S24).

**The lead will run, on the merged build, before any step is called done:** Windows 11: a passkey created and used through the system prompt with Hello; another process cannot use the Hello-gated key.

## L7: Android

- **Role:** `legion:alchemist`
- **Machine:** Mac, then a real phone
- **Owns in RightKit:** `rightkit-android`
- **Owns in Ward:** `android/`, `crates/android-ffi`
- **Wave 1 steps, in order:** P4.5
- **Wave 2 steps (after the format freeze, P2.5):** Phone side of P6.4; P5.9
- **Waits on:** Nothing.

**Adrian's words this lane answers to:**

- "and the same for Android"
- "integration with the OS across every platform is required"

**What to know.** Android cannot create a vault today (A8). A real phone is needed for the final proof.

**The lead will run, on the merged build, before any step is called done:** A real phone: a password and a passkey filled in Chrome and in an app.

## L8: Agents and servers

- **Role:** legion:alchemist-specialist for grants (P6.1, P6.2); legion:alchemist for the rest
- **Machine:** Mac; Linux in a cloud session
- **Owns in RightKit:** `rightkit-vault-agent`, `rightkit-vault-mcp`, `rightkit-vault-connectors`, `rightkit-vault-cli`, `rightkit-vault-ssh`, `rightkit-vault-workload`, `rightkit-owner-approvals`. Not `rightkit-vault-engine`: ask L4 for engine wiring
- **Owns in Ward:** `crates/cli`, `crates/mcp`, `crates/workload-broker`, `packaging/linux`
- **Wave 1 steps, in order:** P0.6 (S13), P6.1, P6.2, P6.3, P6.6, P6.7, P6.5, P7.1, P7.2
- **Wave 2 steps (after the format freeze, P2.5):** P6.4, P7.3, P7.4, P7.5
- **Waits on:** L4 for engine wiring of P6.3 and P6.7. Version 1 has no push service: P6.4 is pull-only.

**Adrian's words this lane answers to:**

- "why would an agent need to see the password? ... muse should be able to paste it without seeing it."
- "If I cannot access it without unlocking, then the agent also should not be able to access it."
- "my server has 1 vault with 100env keys, damned needs 10, rotten needs 10, stunning needs 10, they all have an individual token that allows them access to those only."
- "if an agent wants access on a machine when the user isn't there, they can trigger an approval which can be approved in app? like when i do a wise tansfer"

**What to know.** An agent never receives a secret's value: no reveal, no `read` through a grant, no secret in an agent's environment. Grants stop when the vault locks. The server is the one unattended case: one server vault, one token per program, each bound to its OS user. Fix S22 (the broker's own key file) before anything else in Phase 7.

**The lead will run, on the merged build, before any step is called done:** Muse, as `ward-dev`, completes a task through a grant with no prompt after the first and no secret in any reply or log; with the vault locked the same call is refused; on a Linux box three programs each read their own keys and are refused each other's, with no `.env` on disk.

## L9: Items and passkeys

- **Role:** `legion:alchemist`
- **Machine:** Cloud container
- **Owns in RightKit:** `rightkit-password-vault` only after L2 hands it over (P2.3 merged); `rightkit-vault-health`, `rightkit-vault-import`, `rightkit-email-alias`, `rightkit-passkeys`
- **Owns in Ward:** none
- **Wave 1 steps, in order:** P5.4, P4.6, the alias half of P5.3; then, with `rightkit-password-vault` in hand, P5.1 (types and the form description the screens draw from) and the generator half of P5.3
- **Wave 2 steps (after the format freeze, P2.5):** P5.6, P5.10, P5.11
- **Waits on:** L2 for `rightkit-password-vault`; L4 for engine wiring. L1, L4 and L5 draw your forms on their own surfaces: hand them the form description as soon as it exists.

**Adrian's words this lane answers to:**

- "Secure nodes, saving addresses, cards, and so on, all that kind of data."
- "share link needed for parity with 1password"
- "yeah drop emergency access"

**What to know.** You own rules and types, not screens. Share links wait for the format freeze. Emergency access is not built.

**The lead will run, on the merged build, before any step is called done:** Each item type created, edited and synced as `ward-dev`; a known-breached test password flagged; after the freeze, a share link opens once in a clean browser and then expires.

## L10: Assurance

- **Role:** `legion:alchemist`
- **Machine:** Mac
- **Owns in RightKit:** a new test crate for the malicious-server suite
- **Owns in Ward:** `qa-e2e/`, `docs/`, `.github/workflows/`
- **Wave 1 steps, in order:** P7.0, P0.11, P0.2, P0.7, P0.9, P0.10, P2.4, P8.1, P8.3
- **Wave 2 steps (after the format freeze, P2.5):** P8.2, P8.5
- **Waits on:** Nothing.

**Adrian's words this lane answers to:**

- "Keys saved in a plain text file on a server, just protected by a .gitignore, is really unsafe practice in my opinion."
- "the priprioty is to get ward up and running so i can post and get contibutors to take it further"
- "don't worry about legion audit, i will run it later"

**What to know.** P7.0 changes Adrian's live server (moving secrets out of `.env`, rotating keys): write the exact commands and stop; the lead runs them only on Adrian's word. Do not run the Legion lens audit. `qa-e2e/` is also being changed by the suite QA migration (the qaboss chat): accept its changes, raise problems with it, add no new use of `@rightkit/qa`, `rightkit-qa` or `qa-native`.

**The lead will run, on the merged build, before any step is called done:** Regression register version 2 replays on the merged branch; a tampered `_worker.js` in a test artifact stops the deploy job; each malicious-server attack is refused in Gate.

## Lead

- **Role:** Legion (the main agent).
- **Steps:** P0.1 on the first day; P1.8 once L1 hands back; every merge, Gate run and journey.
- **Merges** one lane at a time into `/Volumes/D/claude/ward` and the RightKit folder, runs Gate once per merge, removes the worktree, runs the lane's journeys, and stores the command, the commit and what was seen against what was expected. The next lane does not merge until those journeys have run.
- **Asks Adrian** only for: the Daybreak run (P2.5); deploying the account service and making the Cloudflare connect flow public; P7.0 on the live server; names (P8.4).
