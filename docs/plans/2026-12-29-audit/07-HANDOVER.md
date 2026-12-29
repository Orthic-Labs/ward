# Handover: the ten lanes

Written 30 December 2026, about 01:45 IST, for the agent taking over. The cloud chats that wrote the code are being archived, so the branches and this file are what you have.

**State in one line:** the ten lanes wrote and tested code in Linux containers. Nothing has been merged, built with Gate, run on a real device or a real Cloudflare account, independently reviewed, or published.

Every test result below is a lane's own report. The lead checked branch heads and simulated the merges, and has not rebuilt anything. Check a result before you rely on it.

## Read first

1. `/Volumes/D/claude/AGENTS.md`: workspace rules.
2. `00-ARCHITECTURE.md`: locked rulings R1 to R9. Do not reopen them.
3. `06-CONTRACTS.md`: formats and routes between lanes. Versions 1.1 and 1.2 at the end override the earlier text.
4. `05-WORK-ORDERS.md` and `03-IMPLEMENTATION-PLAN.md`: what each lane owes and what each step (P0.1 and so on) means.

## Adrian's rules for this work

- No logic in TypeScript. Business logic lives in RightKit, in Rust. Swift and Kotlin only draw.
- No stashing, ever.
- Do not merge `feat/cf-setup-relay-and-signin-apps` into `main`.
- Publish, deploy or make public only when he says so. Making the Cloudflare OAuth client public is permanent, and his to do. P7.0, the live server's `.env` clean-up, runs only on his word.
- Rust and Go run only through `gate` on the Mac and the Dell, never raw `cargo`.
- Never print or read credentials.
- The mockup design is settled. Carry it into the remaining screens; do not redesign it.

## Do not touch

- In this folder, `qa-e2e/go/extension_journeys_test.go`, `launch_test.go` and `cleanup_test.go` are uncommitted work from the QA migration chat. Do not commit, revert or edit them. Add no new use of `@rightkit/qa`, `rightkit-qa` or `qa-native`.
- `/Volumes/D/claude/rightkit` sits on a detached HEAD, and its HEAD moved while this was being written, so another chat is probably using it. Settle who has that folder before you switch its branch. AGENTS.md allows building only in the repository's own folder.

## Branches

Every lane uses the same branch name in both repositories. All are pushed to origin and fetched on this Mac as `origin/lane/...`.

| Lane | Branch | RightKit head | Ward head |
|---|---|---|---|
| L1 web | `lane/l1-web` | `c799c34de` | `7af510129` |
| L2 format and sync client | `lane/l2-format` | `0aabce495` | none |
| L3 server and accounts | `lane/l3-server` | `92380def3` | `d7ad0ba6b` |
| L4 desktop, engine, extension | `lane/l4-desktop` | `12bb3cca8` | `586e96e` |
| L5 Apple | `lane/l5-apple` | `7c56e1892` | `92c5b0cfd` |
| L6 Windows | `lane/l6-windows` | none | `541c30aa7` |
| L7 Android | `lane/l7-android` | `37a5d08e9` | `c424fc592` |
| L8 agents, CLI, servers | `lane/l8-agents` | `63f9ab818` | `db6d81572` |
| L9 items and passkeys | `lane/l9-items` | `2b642d9ca` | none |
| L10 assurance | `lane/l10-assurance` | `7a5151e36` | `89347e06d` |

To see one lane's own changes: `git diff origin/main...origin/lane/<name>` in RightKit, and `git diff origin/feat/cf-setup-relay-and-signin-apps...origin/lane/<name>` in Ward. Most RightKit lanes contain merges of L2 and some of each other, so review L2 first and the rest against it.

## Order of work

1. **Review** L2, L3 and L8 closely: they hold the encryption, the server and the agent access. Then L1, L4, L5, L7, L9, L6 and L10. Check each against its steps and R1 to R9.
2. **Integrate RightKit** on one branch from `main`: L2, L3, L1, L5, L7, L8, L9, L4, L10.
3. **Fix the versions** (next section), then `gate preflight` and `gate build`, and run the tests.
4. **Finish the blockers** below.
5. **Publish RightKit once.** Gate has no way to build Ward against unpublished RightKit, so Ward waits for this. AGENTS.md gives standing approval to publish a named RightKit package (K1, O23).
6. **Merge the Ward lanes** into `feat/cf-setup-relay-and-signin-apps`, repin, `gate preflight` and `gate build`.
7. **Run it for real:** Mac, Dell, iPhone, Android, browser journeys, and a scratch Cloudflare account.

## Merging

Simulated on 30 December in the order above, on the heads of about 01:36 IST. L1 to L4 have moved since, so expect small differences.

- **Ward: no conflicts** in all eight lanes. That says nothing about whether the result compiles.
- **RightKit: only manifests and `INDEX.md` conflict.** The manifests are `Cargo.toml` of `rightkit-passkeys`, `rightkit-vault-import`, `rightkit-vault-provider`, `rightkit-vault-provider-ffi`, `rightkit-vault-wasm` and `rightkit-vault-agent`. Keep every lane's added dependencies, take the newest version numbers, and regenerate `INDEX.md`.

## Versions and generated files

RightKit does not resolve on several lane heads, because L2 raised `rightkit-password-vault` to 0.4.0 and `rightkit-vault-sync` to 0.3.0 while other crates still ask for the old ones.

- Raise the requirements with the command in the message of L2's commit `5d46c8c91`. L5's `5f3235a3c` did part of this by hand.
- Bump every published crate whose manifest or contents changed. Preflight on L7's head names `rightkit-sync-keys`, `rightkit-vault-agent`, `-cli`, `-connectors`, `-native-host`, `-provider`, `-provider-ffi` and `-workload` (checks G29 and G34). The merged tree may name more.
- `node scripts/ownership/catalog.mjs --approve-new-capabilities` for the new account crates, then `node scripts/generate-index.mjs`.
- `e2e-app/Cargo.lock` still lists `rightkit-android` 0.3.11; the crate is 0.4.0.
- `rightkit-account-client` is the publishable client crate. `rightkit-vault-wasm` still depends on `rightkit-account-service`, which cannot be published. Point it at the client.
- Ward pins to raise after the publish: vault engine, native host, passkeys (at least 0.2.7, including `crates/win-passkey`), vault-wasm, cloudflare-setup, `@rightkit/vault-web`, `vault-extension-core`, `vault-ui`, android and RightKitSwift. Read the numbers from the published versions.
- Ward's `.gate.toml` still lists `VaultScreen.tsx`, and `assets/brand/brand.json` is still the green Adrian rejected.

## Blockers, most important first

1. **Recovery does not work over real HTTP.** Contracts 1.2 says a recovery ticket alone opens nothing. L2 has the signed messages; its HTTP transport cannot send the ticket (`rightkit-vault-sync/src/transport.rs:294`), so the reset is refused outside the test server. Both sides do agree that the rotate carries `recovery_ticket` in its body. For the other calls, follow how L3 reads the ticket in `rightkit-vault-sync-server/src/service/header.rs`, then test the two together.
2. **No client has a working recovery screen.** Web: core only (`rightkit-vault-wasm/src/session.rs:449`). iPhone: `apple/Sources/WardAppleGlue/WardRootView.swift:160` says it is not available. Android: none. On the iPhone the used code is not replaced (`rightkit-vault-provider/src/signin.rs:324`), which R9 requires.
3. **Logic still in TypeScript.** The extension's port to Rust (`rightkit-vault-extension-wasm`) stopped partway, and the agent that did it never reported, so review every file it slimmed. Still in TypeScript: the content script `packages/vault-extension-core/src/page.ts` (lines 103, 208, 261 and 280), `packages/vault-ui/src/clipboard.ts:74`, the `vault-ui` controllers, and Ward's `extension/src/popup.ts:103`. `packages/vault-ui/rightkit-lint.json` still allowlists six files, so the lint's zero findings there prove nothing. `packages/vault-web` has 7 lint findings: `session.ts` (3), `signup.ts`, `sync-fetch.ts`, `worker.ts`, `enroll/types.ts`.
4. **Agent peer check by code signature (P6.1, S14) is not built.** Pairing records no signer, so a program is checked by path and user only. It needs Mac and Dell work in `rightkit-daemon` and the engine.
5. **Android has no sync,** so it refuses an account that already has a vault.
6. **Log compaction never runs.** Do not just add `compacted=1`: the server empties old ciphertexts and the client rejects an empty one (`rightkit-vault-sync/src/ops.rs:181`). L2's handover has the design: accept an empty ciphertext only on a pulled operation that a later one supersedes, and let the vault import a revision whose emptied parent it never had.
7. **One known attack still succeeds:** a device with no header record accepts an older header. It is the ignored test in `rightkit-vault-hostile-server`, and the fix belongs in L2's crates.

## What each lane left open

**L1 web.** Its own handover is `web/HANDOVER-L1.md` on its branch, including how to build locally without publishing. Works in its tests: sign-up on both paths, first sync, and a second browser signing in through L3's code. Open: the recovery flow, password change through `/v2/auth/rotate`, upgrading a Worker already claimed, authenticator enrolment, `/login/oauth`, moving to `recover_body`, and the three browser check scripts.

**L2 format.** Reports its vault and sync tests pass (187 + 7 + 6, and 53 + 26). Open: blockers 1, 6 and 7.

**L3 server.** Its own handover is `deploy/L3-HANDOVER.md` on its Ward branch. Contracts 1.2 is served, including `POST /v2/auth/recover`, tested with signatures the test makes itself and not yet with L2's client. Open: with `ACCESS_TICKET_PUBLIC_KEY` unset, the Worker falls back to the old `/v2/recovery/*` routes, so a Ward deployment missing that key must refuse to start instead; the upgrade check from an old Worker has not been rerun; Worker CPU is unmeasured. Question from L3, not ruled: the user's own Worker receives the access ticket, and could use it at `/login/bind` to replace the login. Settle it before launch; a ticket meant only for that Worker would close it.

**L4 desktop.** Reports passing: engine and native host 100, the new extension crate 12, `vault-extension-core` 271, `vault-ui` 143. Ward's extension typechecks and builds, but no browser has loaded it. Built: signed browser requests with clicks bound to one page load, account creation, `vault.passkey.all` with `user_handle`, Windows `--sync`, check-up data, the D2 restyle, the grants list with revoke, and the root-key warning.

Open, in L4's order:

1. Load the built extension in Chromium and run `packages/vault-extension-core/scripts/chromium-check.mjs`.
2. Finish blocker 3.
3. Finish the popup in `vault-ui`: New item, Recently used and copy (P3.2).
4. Finish desktop sign-in (`rightkit-vault-engine/src/account.rs`, `sign_in`). L4 calls it blocked because L3 serves `/v2/account/*`. That is out of date: L3's branch now serves L2's routes, so merge it and test.
5. Approval screen: the 15-minute token cap, and an "allow output" choice that is off by default.
6. The field filler, which needs a way for the engine to push to the browser.
7. Server programs from the desktop, P3.4, the Mac half of P3.7, and screen D4.

Also open: Mac AutoFill writes the sealed copy but does not enrol the keys; `SYNC_METHODS` in L2's crate lists `vault.recovery.reset` and `.passkey` twice.

**L5 Apple.** Sign-in, pairing, sync, wipe on revocation and passkey registration pass in Rust against stand-ins. No Swift has been built with Xcode. Open: recovery screen; the Mac extension's engine path is off; generated passwords ignore a site's rules; L4 must write the vault copy into the Mac App Group and add the host entitlements. Sign-in needs L3's `/v2/auth/*` routes, which L3 now reports serving. On the Mac: `apple/scripts/build-xcframework.sh`, then `Ward-iOS` with Xcode 26.2 or later. A Mac provisioning profile is needed before `engine.entitlements` is wired in.

**L6 Windows.** Type-checks for Windows against L9's branch; its 10 tests pass on Linux. It cannot compile for Windows until `rightkit-passkeys` 0.2.7 is published. Open on the Dell: linking, Windows Hello, and the PRF experiment in `packaging/windows/README.md`. The installer hook is not wired because `right-package sign` refuses an MSIX.

**L7 Android.** Sign-up creates a vault through L3's client; 136 Kotlin tests pass. Never run on an emulator or phone. Open: recovery screen, sync.

**L8 agents.** Built: exit status only unless the owner allowed output; every write through the proxy asks again; grants last 30 days at most and 8 hours by default. GitHub tokens are revoked at 15 minutes, but if the engine dies first GitHub's own hour applies. Open: blocker 4, the field filler, bundling `ward` in the desktop app, a second named user in `rightkit-daemon`, real systemd and TPM. The official MCP conformance tool, run through a bridge, gives 56 passed and 46 failed on the July 2026 version. L8 puts the failures it read down to the bridge and features the server does not offer, and did not read them all.

**L9 items.** Check-up, breach checks, item types and credential exchange are in the crates. Open: the P5.1 patch in `docs/ward-l9/` needs applying and testing; RSA and passphrase-protected SSH keys have no test; callers in L4 and L5 pass `backed_up: false`; PRF and largeBlob are missing in the providers; ML-DSA only has room reserved.

**L10 assurance.** The hostile-server suite has 47 passing and 1 ignored (blocker 7). Open: attacks over real HTTP, including the forged recovery ticket from contracts 1.2, and the reproducible build check (P0.10), which needs Gate. The server secrets runbook is `docs/runbooks/P7.0-SERVER-SECRETS.md` on its branch. The lead has not reviewed it and nobody has run it.

## Checks

| Check | Result |
|---|---|
| Lane tests and lints in Linux containers | pass by the lanes' own reports, except where noted above |
| RightKit `node scripts/preflight.mjs` | fail on every lane that ran it lately: versions, index and catalog |
| `gate preflight --workspace ward` | fail, "RightKit pins are stale or unverified"; run before the lanes, not rerun |
| `gate build` or `gate preflight` on any lane | not run |
| Lead's scope check of lane diffs | pass on early heads of L5 to L10 and on L2 at `114427439`; not repeated since |
| Independent review of any lane | not run |
| Mac, Dell, iPhone, Android, real browser, real Cloudflare | not run |
| Ward extension tests | 5 of 15 fail in L4's report, from before the port to Rust and not rerun; they check the old click-only design and need rewriting |

## Only Adrian can do these

- Register an AAGUID for Ward's passkeys. Until then it is all zeros, in one constant.
- Make the Cloudflare OAuth client public, and supply the Cloudflare account and deploy token.
- Approve an app release, and say when P7.0 may run.

## Still owed outside the lanes

- Mockups for Check-up, Generator, Shared, Settings, New item and the iPhone type chips, in the settled style.
- The Dell's Ward checkout is behind this branch.
