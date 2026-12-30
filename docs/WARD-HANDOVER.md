# Ward handover

Written 29 December 2026 for Adrian D'souza, to hand Ward to one chat that finishes it end to end. It replaces the back-and-forth between a reviewing chat and a building chat.

Read this first, then `docs/WARD-FINAL-SHAPE.md` (the requirements). Where the two disagree on what to build next, this file wins. Where they disagree on a requirement, the spec wins and this file should be corrected.

Everything under "State" was checked against GitHub and the package registries on 29 December unless marked "reported", which means a building agent said it and it was not independently verified.

---

## 1. Adrian's decisions

These are settled. Do not reopen them.

### Product
1. The product is **Ward**, by Orthic Labs. Free, open source, Apache-2.0. Adrian signs every build.
2. Releases use RightKit's existing installer, signing and update setup, like every other app.
3. Parity with what Adrian uses today (NordPass) is the bar: "nothing worse than currently set up".

### Language and where code lives
4. **No logic in TypeScript.** Logic is Rust, in RightKit. TypeScript is allowed only for React screens and the few lines that load the Rust code in a browser. If something seems to need TypeScript logic, ask first.
5. **All business logic lives in RightKit.** The Ward repo holds screens, wording and configuration. This includes storage access, key handling, sync, setup, sign-in, import, messaging between windows, and anything that decides or validates.
6. The vault is Rust everywhere: native in the Mac and Windows apps, through a bridge on iPhone, WebAssembly on the web. The sync server is Rust. No Go.

### Shape
7. The deliverable is **web + Cloudflare + Mac hub + Windows hub + iPhone**, in parallel. Android later. Linux desktop is unsupported in version 1.
8. Each user's vault lives in **their own Cloudflare account**. Orthic hosts no vault data. Looking after their Cloudflare is the user's job.
9. Every device keeps its own encrypted copy and syncs with the user's Cloudflare. It works offline.

### Onboarding
10. **The website is the front door.** New users sign up at **ward.orthiclabs.com**: master password, Emergency Kit, Cloudflare setup, import.
11. **Apps only sign in.** Mac, Windows and iPhone open at sign-in. No vault creation, no Cloudflare setup, no other onboarding in any app. Vault creation stays available in the tester build only, for QA.
12. Orthic hosts the static web app on Cloudflare Pages at ward.orthiclabs.com. The rest of orthiclabs.com stays on Hetzner.
13. Cloudflare setup is as automatic as possible: sign in with Cloudflare and Ward does the rest. A pasted token with narrow permissions is the fallback.
14. Web release shape: **one release with Cloudflare setup switched on.** No "merged but off" state on `main`. Until the Cloudflare OAuth app is public, the one-click button is hidden and only the token path is shown.
15. **Making the Cloudflare OAuth app public is permanent and needs Adrian's explicit yes on the day.** Nobody else does it.

### Extension and desktop
16. The extension stays **thin** and needs the desktop app, which runs in the background.
17. The extension popup unlocks with Touch ID or Windows Hello without opening the app, and has search, list, item detail, **reveal**, copy, edit and the generator.
18. Copied passwords clear from the clipboard after a short time. Today 30 seconds. A user setting is fine.
19. The desktop app serves passwords and passkeys outside the browser too: a global quick-access window, and the system passkey provider where the OS allows it.

### Standing constraints
- QA uses only the synthetic tester (`ward-dev`). Never the installed app or Adrian's daily vault.
- The storage and key format is not frozen until an outside review answers the spec's four yes/no questions.
- SSH stays signature-only and owner-only. No general agent access to the vault.
- Fill is a deliberate click. Nothing fills on page load.
- The iPhone AutoFill extension is read-only; creating a passkey hands off to the app.
- Nothing is published, deployed to production or made public without Adrian saying so for that exact thing.
- Reports say "not run" for anything not run, and name the OS, browser and device for anything run.
- Ask Adrian short yes/no questions. He does not want long prose.

---

## 2. State

### Repos and live site
| Thing | State |
|---|---|
| `Orthic-Labs/ward` `main` | `b1b120c`. Front door, sign-up steps, Apps page, deploy workflow. Cloudflare setup not present. |
| Live site | https://ward.orthiclabs.com serves the `26cbed8` build (reported verified: 8 files and 10 headers match). Sync is off there: sign-up creates a vault in that browser only. Not publicised. |
| `feat/cf-setup-relay-and-signin-apps` | `cc25e53`. Web Cloudflare setup, relay, sign-in-only apps. **Not merged. Do not merge as is** (section 3). |
| `chore/regression-register` | `33ee7fd`. Regression register, 12 of 12 (reported). Not merged. |
| `bogusyogi/rightkit` `main` | `019c4665c`. |
| Deploy | `.github/workflows/deploy-web.yml` on `main`: manual, `main` only, approval environment `ward-web-production`, no rebuild, verifies the live site after. `CLOUDFLARE_ACCOUNT_ID` is set. `CLOUDFLARE_PAGES_API_TOKEN` was blocked on a token permission; confirm it exists. |

### Published RightKit packages
| Package | Version | What |
|---|---|---|
| `rightkit-cloudflare-setup` | 0.1.1 | **Rust.** Generic Cloudflare setup: a list of Workers with D1, R2, Durable Objects, vars, secrets, cron. Tags what it creates, refuses what it did not, safe to re-run. Signs in through `rightkit-oauth`. Calls Cloudflare directly. |
| `@rightkit/cloudflare-workers` | 0.1.0 | Prebuilt Workers with SHA-256 manifest: vault sync, relay, signal. |
| `rightkit-vault-wasm` | 0.4.0 | The vault for the browser. |
| `@rightkit/vault-web` | 0.6.2 | Web vault package. **Also holds the TypeScript setup client (1,098 lines) and relay (199 lines) that decision 4 rules out.** |
| `rightkit-vault-sync-worker` | 0.2.0 (inside the Workers package) | Rust sync server. Applies its own migrations, makes its own signing secret, owner claim tied to a public key. |

### Cloudflare
- Two OAuth apps are registered on Adrian's account, both **private**: Ward and Prana. Ward's redirect is `https://ward.orthiclabs.com/setup`, plus the preview address.
- A rate-limit rule on the `orthiclabs.com` zone covers `/api/cf-setup/*` (reported).
- Preview deployments go to the `ward-web` Pages project's preview branch.

### What has actually been proven
| Claim | Evidence |
|---|---|
| Rust setup crate works on a real account | Prana: three Workers deployed through OAuth on the free plan, 6 of 6 live checks (reported in detail). |
| Rust sync server fits the free plan | 528 KiB compressed against a 3 MiB cap. 277 of 277 requests with forced cold starts, 0 refused. Cold requests take 20 to 45 ms CPU against a nominal 10 ms limit, so this is an observation, not a guarantee. The sync client retries once. |
| Web sign-up works end to end with a pasted token | Live on the preview, on Adrian's own account (reported). Flow reproduced locally in a browser with the relay faked. |
| Web sign-up with one-click Cloudflare sign-in | Passed live once on an earlier commit (reported). **Broken on the current branch**, reproduced locally (section 3). |
| Mac and Windows sign-in only | Built through Gate on Mac (reported). Dell not run. |
| iPhone sign-in only | Built and launched on the simulator (reported). No physical device. |

### What Cloudflare allows (tested)
- Any customer can register an OAuth app. Browser apps use the authorization code flow with PKCE and no secret.
- The app's `allowed_cors_origins` setting opens `dash.cloudflare.com/oauth2/*` to the browser. It does **not** open `api.cloudflare.com`. Cloudflare's management API refuses browser preflight for OAuth tokens and API tokens alike.
- So a web page cannot create the database, bucket or Worker directly. It needs a relay on the same origin. Native apps do not.
- Smallest scope set for setup: `account-settings.read`, `memberships.read`, `workers-scripts.write`, `d1.write`, `workers-r2.write`. Scope names are dot-delimited; colon-delimited ones are refused.
- A public app needs a name, logo, client URL and a DNS TXT record on that URL's domain. **Going public cannot be undone, and the domain is then fixed.**

---

## 3. The work, in order

### 3.1 Rebuild web Cloudflare setup in Rust (first)

The current web setup is TypeScript: `packages/vault-web/src/cloudflare-setup.ts`, `cloudflare-setup-relay.ts` in RightKit, and `web/src/onboarding/cf-popup-bridge.ts` plus `setup-flow-logic.ts` in Ward. Decision 4 rules that out. Stop fixing it.

Build:
1. `rightkit-cloudflare-setup` becomes the single setup engine. Give it a pluggable transport: direct for native apps, through the relay for the web.
2. Make it build for WebAssembly, with the desktop sign-in and OS credential store optional. **First task: confirm this is possible and report.** The crate already has a `secrets` feature that gates the credential store.
3. In Rust, compiled for the browser: PKCE sign-in, the token path, the setup sequence, bundle hash verification, the owner claim, and the messaging between the sign-up page and the sign-in window.
4. The relay as a Rust Worker with the rules already reviewed:
   - forwards only to `api.cloudflare.com`, only the allowlisted setup calls
   - no SQL route, no secrets route
   - requires the user's own token, adds none
   - same-origin only
   - rate limited at Cloudflare's edge
   - stores nothing, logs nothing
   - built in CI and included in the build manifest
5. Ward keeps React screens and wording only. Delete the TypeScript logic files once the Rust path passes the same checks.
6. Move the relay and window messaging out of the vault package so any web app can use them. One shared definition of Cloudflare OAuth endpoints and scope sets for the Rust, Swift and web sign-in code. The Swift code in RightKit (`CloudflareOAuth.swift`) had colon-delimited scopes; a fix was merged, confirm it.

Keep these behaviours from the current branch. They are right and were tested:
- Sign-up stays on `/`: master password, then Emergency Kit with "I have saved it", then Cloudflare, then a done screen showing the sign-in address, then the vault opens directly.
- **The Secret Key is shown before any Cloudflare work starts.** Showing it later loses it when the tab is closed mid-setup. This was reproduced.
- A Cloudflare failure shows its own screen with Retry and Continue without sync. Never back to the password form.
- "Start over" appears only when the browser holds a locked, empty, unsynced vault with no passkey. The check and the erase are RightKit functions.
- Cloudflare's sign-in address is allowed only on the `/setup` route. The vault route allows itself and `https://*.workers.dev`, with the exact sync address pinned at run time. Adrian approved this split.
- The one-click button is hidden while the OAuth app is private (`CLOUDFLARE_OAUTH_PUBLIC`).
- The OAuth token is revoked when setup ends. No long-lived access is requested. A pasted token comes with a reminder to delete it.
- The user picks the account when they have more than one.

Known bug to design out: the site sends `Cross-Origin-Opener-Policy: same-origin`. Under that header, once the sign-in window goes to `dash.cloudflare.com`, the opener reads `popup.closed` as true. The current code polls that, treats it as a cancel and stops listening, so the returning window reports "The main Ward tab did not respond". Do not use `popup.closed`. Test with the real `_headers`.

### 3.2 Merge gates for the web release

No merge to `main` until all pass:
1. The Rust setup path, run in a real browser, both sign-in and token, on the preview.
2. The regression register.
3. A brand-new free Cloudflare account. Adrian creates it. Record every extra step a first-time user hits: a payment card before R2 can be used, claiming a `workers.dev` address, email verification, an administrator having switched off public OAuth apps.
4. One Safari run. Adrian must tick Safari, Settings, Developer, "Allow Remote Automation", or do it by hand. Edge if available.
5. Token lifetime and revoke: after revoking Ward's access in Cloudflare, the user's sync server and vault keep working.

Then, on one day, with Adrian's yes: merge with the switch on, deploy, and make the OAuth app public.

### 3.3 Sign in on a new device

Apps open at sign-in, but there is no "sign in with what's on my Emergency Kit" yet. Today a new device joins by pairing from one already signed in, or by recovery.

Build, in RightKit: sign-in with sign-in address, Secret Key and master password, typed or scanned from a setup code. Same screen on web, Mac, Windows and iPhone. Flag in Ward: `SETUP_CODE_SIGN_IN_WIRED`.

Open question for Adrian if it comes up: sign-in by setup code (recommended, needs nothing hosted) or by email with a lookup service Orthic runs (needed for Google sign-in later).

### 3.4 Extension popup at parity

The extension fills on an explicit click and nothing else. Build the popup in RightKit's extension package, answered by the background desktop app: biometric unlock, search, list sorted by last used, item detail, reveal, copy, edit, create, generator, save and update after login. Sharing is deferred.

### 3.5 Desktop, Windows, iPhone

Each needs to be driven for real, not only built:
- Mac: the GUI journeys in `journeys.toml` in a real session, on a signed dev build.
- Windows: the same on the Dell. Windows passkey provider last, once a signed package exists.
- iPhone: on a physical phone. Pair, unlock with Face ID, sync, fill a password in Safari.
- Quick-access window by global shortcut.

### 3.6 Import

Web import is a screen with no logic (`WEB_IMPORT_WIRED` is false). Build reading and saving an export in RightKit, as one removable batch. Passkeys only transfer from apps that support passkey transfer; say so per source.

### 3.7 Before any public release

- Outside cryptography review, answering the spec's four questions. Adrian chooses the reviewer. Pack is in `docs/security-review/`.
- Signed installers and updates through RightKit's release standard.
- Security lock-down of ward.orthiclabs.com: hardware-key sign-in on Cloudflare, DNS and registrar; registrar lock.

---

## 4. How to check the web flow yourself

This repo builds and runs on Linux with Rust 1.100.1 and pnpm. It does not need Gate.

```
cd web
pnpm install --frozen-lockfile --ignore-scripts
rustup target add wasm32-unknown-unknown
pnpm exec rightkit-vault-wasm-build --install-tools
pnpm run wasm:build
pnpm run typecheck
node --test scripts/*.test.mjs
pnpm exec vite build
```

Then serve `web/dist` and drive it with Playwright, faking the relay and Cloudflare. Three scripts used during review are in `docs/handover/`. They are review aids, not part of the test suite, and they name selectors from commit `40bcdaa` to `18e24d3`; update them as screens change.

- `serve-with-isolation-headers.py <dist>`: serves the build with the same isolation headers as the live site. Without them the sign-in window bug does not show.
- `browser-check-setup.py`: token path with Cloudflare setup forced to fail. Checks the kit appears first, the failure screen, reload, start over.
- `browser-check-oauth-popup.py`: the sign-in window round trip.

What this cannot cover: real Cloudflare, Gate, and Mac, Windows or iPhone builds.

---

## 5. Lessons from the last five days

1. **Read the code and run it.** Several "pass" reports were true for the build and false for the user. Three real bugs were found only by running the flow in a browser: the Secret Key lost on failure, lost again on reload, and the sign-in window that never answers.
2. **"Not run" items hide the breakage.** The broken sign-in window was listed as "not run" on the commit that broke it.
3. **Logic drifts into the app and into TypeScript unless stopped at review.** It happened three times in two days: start-over storage code, window messaging, and the whole setup client.
4. **Ask Adrian for unblockers once, early.** Most stalls were waiting on a token permission, a browser setting, an account or a click.
5. **One owner.** Reviewing in one chat and building in another doubled the work.

---

## 6. What Adrian needs to do

1. Create a brand-new free Cloudflare account for the first-time-user test.
2. Safari: Settings, Developer, "Allow Remote Automation".
3. Confirm `CLOUDFLARE_PAGES_API_TOKEN` exists, or give the building chat permission to create a Pages-only token.
4. On release day: the yes to merge with setup on, and the yes to make the OAuth app public.
5. Choose the cryptography reviewer before any public release.
