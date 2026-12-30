# Ward by subsystem: what we do, what others do, and the gap

29 December 2026. Companion to [01-REPO-AUDIT.md](01-REPO-AUDIT.md) (what is in the code) and [03-IMPLEMENTATION-PLAN.md](03-IMPLEMENTATION-PLAN.md) (what to build). P-numbers point at steps in the plan. A- and S-numbers point at findings in the audit.

## How to read this

- **Ward facts** come from reading Ward at `cc25e53` and the RightKit checkout. What has since been run is in 01 §7.
- **Competitor facts** come from a research pass on 29 December 2026 (13 read-only researchers, public sources). A second pass added links (04-SOURCES.md), and a Gemini review then corrected that pass against primary vendor documents; its corrections are applied here and listed in 04. I opened a handful of sources myself; the rest is other readers' work. Where a researcher saw only a search summary, or a site refused the fetch (nordpass.com returned 403), the claim is marked "unconfirmed".
- **Rule applied to every plan line:** the logic lives in a RightKit crate. Ward holds screens, copy and configuration. TypeScript draws screens and loads the Rust; it does not decide, validate, store or encrypt.

## The fourteen subsystems

| # | Subsystem | Where the logic lives | State today | Against the best open source |
|---|---|---|---|---|
| 1 | Cryptography and keys | `rightkit-password-vault` | Built, unreviewed, format not frozen | Design ahead; assurance behind |
| 2 | Local storage | `rightkit-password-vault`, `rightkit-vault-provider` | Built; lookup index never attached (S9) | Level |
| 3 | Sync protocol and server | `rightkit-vault-sync`, `rightkit-vault-sync-server`, `rightkit-vault-sync-worker` | Ran live once | Ahead on tamper detection; behind on push and log growth |
| 4 | Cloudflare setup | TypeScript today; `rightkit-cloudflare-setup` exists unused | Token path ran once; one-click broken | None found doing this; it is Ward's own idea |
| 5 | Web vault | `rightkit-vault-wasm` plus 6,531 lines of TypeScript | Sign-up works; second browser impossible (A4) | Behind |
| 6 | Desktop app and engine | `rightkit-vault-engine`, `rightkit-tauri-shell` | Built; no background mode (A5) | Behind |
| 7 | Browser extension and host | `rightkit-vault-native-host`, `packages/vault-extension-core` | Click-to-fill only; host open to any local program (S1) | Well behind |
| 8 | Phones and OS credential providers | `rightkit-vault-provider`, `rightkit-vault-provider-ffi`, RightKitSwift, `rightkit-android` | iPhone cannot hold a vault (A1, A2); Android never run | Well behind |
| 9 | Passkeys | `rightkit-passkeys` | Core built; providers pass no extensions | Behind |
| 10 | Items, generator, check-up | `rightkit-password-vault`, `rightkit-vault-health`, `rightkit-email-alias` | Core rich; screens thin | Core level; screens behind |
| 11 | Import, export, credential exchange | `rightkit-vault-import` | Wide importer set; web switch off | Level on import; behind on live transfer |
| 12 | Agent access | `rightkit-vault-agent`, `rightkit-vault-mcp`, `rightkit-vault-connectors`, `rightkit-vault-ssh`, `rightkit-vault-cli` | Built, never run on a machine | Ahead on "use without seeing"; behind on identity and approvals |
| 13 | Servers and workloads | `rightkit-vault-workload`, Ward `crates/workload-broker` | Built, not packaged, no delivery to a process | Behind |
| 14 | Release and assurance | Gate, RightKit release tools | No audit, no SBOM, no reproducible build | Well behind |

---

## 1. Cryptography and keys

**What Ward does.** Master password through Argon2id (64 MiB, 3 passes, 4 lanes), mixed with a 256-bit Secret Key by HKDF-SHA-256. That unlocks an account root key, which unwraps per-collection keys, which unwrap a key per saved revision. Items are sealed with XChaCha20-Poly1305. Attachments use a chunked stream. Each device has an Ed25519 signing key and an X25519 key for receiving wrapped keys. Device unlock uses the Secure Enclave, Windows Hello or the Android Keystore.

**What others do.**

| Product | Approach | Assurance |
|---|---|---|
| Bitwarden | New accounts since November 2026: Argon2id by default and ML-DSA signing keys. Vault items are still AES-256-CBC with HMAC; XAES-256-GCM is announced as the next step. Sharing still RSA; hybrid ML-KEM planned for 2027 | Many published audits. ETH Zurich published 12 attacks on its older design, which drove the rewrite |
| KeePassXC | KDBX4 file: Argon2, AES or ChaCha20, one file key. No server | ANSSI security visa |
| Proton Pass | Random AES-256-GCM keys per vault and item, wrapped with OpenPGP keys for sharing | Recurity audit, May 2026 (second reader) |
| AliasVault | Argon2id, AES-256-GCM, passkey PRF quick unlock. Its whitepaper (v0.6, November 2026, §13.2) states that vault freshness is not verified, by design | Independent audit expected before the end of January 2027 |
| gopass | age or GPG recipients; age has a native ML-KEM-768 hybrid | No formal audit found |
| 1Password (closed) | Secret Key plus password (the model Ward follows), hybrid post-quantum TLS, post-quantum (ML-DSA) passkeys | White paper, repeated audits |

**Ahead.** A mandatory Secret Key; none was found in the open-source products compared. A key per revision. Metadata sealed with the item.

**Behind.**

| Gap | Finding | Plan |
|---|---|---|
| No outside review; format not frozen | Handover | P2.5 |
| No suite identifiers, so no clean way to change an algorithm later | Standards research | P2.1 |
| Key wraps use X25519 alone and sit in the server log; a recorded log is open to a future quantum computer | Standards research, review pack `:71`, `:242` | P2.2 |
| KDF settings not authenticated; a tampered file can lower them | S5 | P0.5 |
| Revision flags outside the seal; no vault-wide integrity value | S6 | P0.5 |
| Revoking a device does not rotate the root key | S8 | P0.5 |
| Bodies not padded; attachment chunks bind only the attachment ID; passwords not Unicode-normalised | S20 | P2.3 |
| No white paper and no published malicious-server tests | Open-source research | P2.4 |
| `curve25519-dalek 5.0.0` in Ward's root lock carries an advisory. It is narrow: x86_64 built with AVX-512 only, and X25519 is unaffected | Scanner | P0.1 |

## 2. Local storage

**What Ward does.** SQLite on desktop and phones, one row per revision, sealed. A separate SQLCipher index lets the OS credential providers look up a site without opening the whole vault. In the browser, sealed rows live in IndexedDB and keys live only in a WASM worker's memory.

**What others do.** Bitwarden keeps a sealed JSON cache per client. KeePassXC is one sealed file. Proton Pass and AliasVault keep a sealed local database. None was found keeping full revision history locally the way Ward does.

**Gaps.** The provider index is never attached outside tests (S9, P0.5). The browser never asks for persistent storage, so the only copy of an unsynced vault can be evicted (S18, P0.4). Trash is fixed at 30 days and revisions are never pruned (P5.2).

## 3. Sync protocol and server

**What Ward does.** Every change is signed by the device and chained to the one before. Devices publish checkpoints, so a server that drops, reorders or rolls back changes is caught. The server is Rust, built as a Cloudflare Worker with D1 and R2 in the user's account, or as a self-hosted binary with SQLite. Clients poll every 60 seconds.

**What others do.** Bitwarden and Proton run a central server and push changes over a live connection; neither detects rollback by the server. AliasVault says outright that it has no rollback protection. Passbolt and Psono are server-first team tools. Padloc syncs sealed blobs. KeePassXC leaves sync to the user's file service.

**Ahead.** Rollback and fork detection. The user owns the server. Orthic holds nothing.

**Behind.**

| Gap | Finding | Plan |
|---|---|---|
| No push; a change takes up to 60 s, and the web vault syncs only on a button | Web reader | P1.7, P6.4 |
| Log never compacted; counts against a 250 MB cap | S12 | P0.8 |
| Worker CPU p75 11.7 ms against the free plan's 10 ms limit | Handover | P1.2 (measure, then trim or document the paid plan) |
| iPhone never starts sync | A2 | P4.1 |
| Conflicts are kept, with no screen to settle them | Feature inventory | P5.2 |

## 4. Cloudflare setup

**What Ward does.** The website creates a D1 database, an R2 bucket and the sync Worker in the user's own Cloudflare account, then shows a sign-in address. Two routes: paste an API token (works), or sign in with Cloudflare in one click (hidden; the sign-in window never answers under the site's isolation headers). Cloudflare's API does not allow browser calls, so requests pass through a relay on Orthic's site.

**What others do.** None found. Bitwarden, Passbolt and Psono self-hosting means running containers. This is Ward's most distinctive piece and the least finished.

**Gaps.**

| Gap | Finding | Plan |
|---|---|---|
| About 2,500 lines of TypeScript do OAuth, PKCE and provisioning; the Rust crate that already does this for Prana is unused | Audit §2 | P1.1 |
| Pop-up sign-in cannot work with the isolation headers | Handover 3.1 | P1.1 (same-tab redirect) |
| No clean-up schedule; a claimed Worker is never upgraded | S11 | P1.2 |
| The token has account-wide edit rights and passes through Orthic's relay; the screen says otherwise | S2 | P1.2 |
| Secret Key lost on setup failure and on reload | Handover §5 | P1.4 |

## 5. Web vault

**What Ward does.** Sign-up, Emergency Kit screen, unlock, list, reveal, copy, a login-only form, a devices page. Strict page policy (no inline script, Trusted Types, subresource hashes, cross-origin isolation).

**What others do.** Bitwarden's and Proton's web vaults are full clients: every item type, import, export, sharing, reports, settings. Bitwarden's web vault is also where organisations are managed.

**Behind.** A second browser cannot sign in (A4, P1.5). The session is unlocked with no idle lock during setup (S3, P0.4). The page may connect to any `*.workers.dev` (S10, P0.4). Import is switched off (P1.6). Only logins can be edited (P5.1). No offline worker, no background sync (P1.7).

## 6. Desktop app and engine

**What Ward does.** A Tauri window in the RightKit shell, a `ward-engine` process that holds the unlocked vault, quick access, clipboard clearing after 30 seconds. "Sign in" is device pairing or restore.

**What others do.** Bitwarden, Proton Pass and KeePassXC all stay in the tray, start at login and serve the browser while the window is closed. KeePassXC adds auto-type into any window and a system SSH agent. Bitwarden uses Windows Hello and Touch ID and offers, as a setting, to require the master password on first unlock after a restart (mandatory from August 2025, optional again since release 2025.11).

**Behind.**

| Gap | Finding | Plan |
|---|---|---|
| No tray, no background mode, no start at login | A5 | P3.1 |
| Sign-in with address, Secret Key and password is not offered; only pairing | Desktop reader | P3.6 |
| Quick access is system-wide on Windows only | Desktop reader | P3.5 |
| Windows ships one installer type; no MSIX; Mac Touch ID may lack its entitlement | S17 | P3.7 |
| Auto-lock fixed at 5 minutes; no PIN unlock | Feature inventory | P5.9 |
| Changing the master password asks for nothing | S7 | P0.6 |
| The engine takes owner commands from whatever started it | S14 | P0.6 |
| The development build loads its window from a fixed local port and trusts it by window name | S23 | P0.12 |

## 7. Browser extension and native host

**What Ward does.** A Chromium MV3 extension. Click the Ward mark in a field, the extension asks a native host, the host asks the engine, the engine matches the exact site and returns the password. Nothing else.

**What others do.** Bitwarden and Proton Pass extensions are complete clients: unlock, search, save and update prompts, one-time-code fill, card and identity fill, passkey create and use by overriding the page's credentials API, Firefox and Safari. KeePassXC-Browser is thin like Ward's and talks to the desktop app, but still saves, updates and fills codes. In August 2025 a researcher showed at DEF CON that pages could trick in-page extension menus into clicks (write-up updated January 2026); Bitwarden, Proton Pass, NordPass, Dashlane and KeePassXC-Browser shipped fixes.

**Behind.**

| Gap | Finding | Plan |
|---|---|---|
| Any program running as the user can start the host and read a site's password while unlocked | S1 | P0.3 |
| Popup cannot unlock, search, reveal, copy, edit or generate | A6 | P3.2 |
| No save or update prompt (first item on the NordPass parity list) | A6 | P3.3 |
| No one-time-code, card or address fill | Feature inventory | P3.3, P5.5 |
| Chromium only | Desktop reader | P3.4 |
| In-page UI not hardened against click tricks | OS research | P3.4 |
| Needs the desktop app; your brief says the browser extension should reach the Cloudflare vault with no app | Sync reader | P3.8, needs your ruling |

## 8. Phones and OS credential providers

Your rule: every time the OS asks for a credential, Ward must be able to answer, on every platform. Today it cannot on any.

| Platform | What the OS offers | Ward today | Who ships it | Plan |
|---|---|---|---|---|
| iOS | Password and passkey provider (17+), one-time codes and text insert (18), automatic passkey upgrade (18), save-password and generate requests (26.2), app-to-app credential transfer (26) | Password fill only. Passkey creation cannot succeed (A3). No vault on a fresh phone (A1, A2). Biometrics only, no passcode (S16). No idle lock (S19) | Proton Pass, Bitwarden, 1Password | P4.1, P4.2 |
| macOS | Same provider framework (14+ for passkeys); Developer ID distribution works with the right entitlement and profiles | Extension is built and not embedded in the app (A7) | 1Password (2026) | P4.3 |
| Windows 11 | Plug-in passkey provider (since the November 2025 update); must be packaged; Hello for user verification | Provider compiles. A package manifest fragment exists; no MSIX is built and it has never run. No PRF. Any local program can unregister it through its public command alias (S24) | 1Password, Bitwarden | P4.4 |
| Android | Credential Manager provider (14+) and Autofill service (8+); Chrome uses third-party autofill natively since 135 | Source only. Nothing creates the vault. Browser allowlist empty (A8) | Proton Pass, Bitwarden, 1Password | P4.5 |
| Linux | No system passkey provider exists yet | Nothing | None found; 1Password uses its extension | P4.7 |

Details that matter when building: the iOS extension has a tight memory limit (about 120 MB by a third-party measurement; Apple publishes no figure), so Argon2id at 64 MiB fits only with care; unlock there should use the hardware key, not the password. `.biometryCurrentSet` alone gives no passcode fallback; `.userPresence` does. On Windows, a Hello `KeyCredential` has no decrypt call (it signs, and can derive a shared secret), so "Hello-gated key" needs checking against another process using it without Hello.

## 9. Passkeys

**What Ward does.** ES256 only, discoverable, user verification required, attestation "none" with an all-zero AAGUID, counter 0. PRF and largeBlob exist in the core; the providers pass empty extensions. Flags say backup-eligible but not backed up, which is wrong for a synced key.

**What others do.** Bitwarden, Proton Pass and 1Password store and sync passkeys on every platform. AliasVault uses PRF to unlock. WebAuthn Level 3 (a W3C Recommendation since August 2026) adds conditional create, the signal API and related origins. 1Password has started offering post-quantum (ML-DSA) passkeys.

**Behind.** PRF and largeBlob through the providers; correct backup flags; a registered AAGUID; signals (unknown credential, all accepted, name change); automatic upgrade; room for ML-DSA key sizes. All P4.6.

## 10. Items, generator and check-up

**What Ward does.** Twenty item templates in Rust: login, password, passkey, note, card, identity, bank account, passport, driving licence, software licence, Wi-Fi, membership, insurance, certificate, federated sign-in, SSH key, API credential, server, database. Generator for passwords, passphrases and usernames. Check-up for weak, reused, old, two-factor-available and (opt-in) breached passwords. Travel mode. Email alias crate for SimpleLogin, Addy.io and Fastmail.

**What the screens offer.** The web form edits title, username, websites and password. Tags and folders can be set but not filtered. No archive, pin or bulk action. No alias screen. No per-site generator rules.

**What others do.** Bitwarden: login, card, identity, note, SSH key, custom fields, Send (one-off sharing), organisations, emergency access, reports. Proton Pass: aliases built in, sharing, emergency access, Pass Monitor. KeePassXC: custom fields, attachments, auto-type. Closed products go further (see the closed-product section below).

**Gaps.** Editors for every template (P5.1). Organisation and history screens (P5.2). PIN generator, per-site rules, aliases (P5.3). Breach checks surfaced (P5.4). Card and address fill (P5.5). Share links (P5.6). Emergency access (P5.7). Shared vaults (P5.8). Types you asked about that are missing from the core: crypto wallet, medical record, user-defined types, stand-alone documents with expiry reminders (P5.1, P5.11).

## 11. Import, export and credential exchange

**What Ward does.** Importers in Rust for NordPass, 1Password (CSV and 1PUX), Bitwarden (CSV, JSON, encrypted), KeePass (XML, KDBX), Chrome, Edge, Brave, Opera, Firefox, Apple, LastPass, Dashlane, Keeper, RoboForm, Proton and the FIDO exchange format. Web import is switched off. 1PUX attachments are dropped.

**What others do.** The FIDO Credential Exchange Format became a Proposed Standard in August 2025. Apple (iOS 26) and Android now move credentials, including passkeys, directly between apps. Google Password Manager, 1Password, Bitwarden and Dashlane support the Android transfer; Proton lists it as planned in its roadmap (second reader).

**Gaps.** Turn web import on (P1.6). Live app-to-app transfer in both directions, which is the only way to move passkeys (P4.2, P4.5). Enpass importer and 1PUX attachments (P5.1). An encrypted export a user can restore from without any server (P5.2).

## 12. Agent access

**What Ward does.** `ward-mcp` offers eight tools. An agent asks for a service; the owner approves; Ward makes the GitHub, GitLab, Stripe or Cloudflare call and returns the answer. The agent never holds the secret. Grants last at most 24 hours and 1,000 uses. `browser_login` and `ssh_sign` are stubs. RightKit's CLI already has `read`, `run` and `inject` with `ward://item/field` references; Ward blocks them by design.

**What others do.**

| Product | How an agent gets a credential | Approval |
|---|---|---|
| 1Password CLI and service accounts | Reads the value (`op read`, `op run`, `op inject`) | Per terminal session, 10 minutes idle, 12 hours at most; service accounts need none |
| 1Password Environments MCP and Agentic Autofill | Names only; 1Password fills the page | Environments: per client until the app locks. Agentic Autofill: once approved, an item can be reused for up to 30 days (second reader) |
| Bitwarden Agent Access (preview) | Returns fields or injects into the environment | Blog says per credential; the README shows no step |
| Proton Pass | Scoped, expiring agent token; the agent reads the value | Two-hour sessions, a written reason, monitoring |
| Infisical Agent Vault | An HTTPS proxy swaps in the real credential | Agent token and egress rules |
| GitHub Apps, HashiCorp Vault | Mint a short-lived, narrow token | Policy |

**Ahead.** Ward's default, "use, never see", is the strictest in the market. Infisical's proxy and 1Password's fill match it; fnox also describes a credential proxy.

**Behind.**

| Gap | Finding | Plan |
|---|---|---|
| An agent's identity is the `ward-mcp` binary plus the OS user; two agents can take each other's grants | S4 | P6.1 |
| Approval is a button click, with no biometric | S13 | P0.6, P6.2 |
| No way to approve when away from the desk | Agent research | P6.4 |
| Grants cannot be revoked one at a time; 24-hour ceiling | Agent reader | P6.2 |
| Nothing for a legacy password that has no connector: no proxy, no minted token, no reveal | Agent research | P6.5, reveal needs your ruling |
| No command an agent can run from a shell | Agent reader | P6.3 |
| No system SSH agent, which KeePassXC and 1Password have | Open-source research | P6.7 |

Two limits no design removes. A wrapper cannot hide an environment variable from an agent that chooses the command (`ward run -- env` prints it), so `run` counts as reveal unless the command is pinned. And no check reliably tells two programs apart when both run as the same OS user; a real boundary is a separate user, container or machine.

## 13. Servers and workloads

**Your case.** Keys on the Headspace server sit in `.env` files. A `.gitignore` keeps them out of git and does nothing else: any process running as that user, any backup, and any path-traversal bug can read them.

**What Ward does.** A workload broker in RightKit seals shares to a machine key with a 90-day credential. It is not packaged for Linux and has no way to hand a secret to a process. Its own design note says the broker and its agents run as the same OS user, and on Mac and Windows the key sits in a file that user can read, so a compromised agent can copy the key and the vault and open every shared credential offline (S22).

**What others do.**

| Tool | How the secret reaches the program |
|---|---|
| 1Password (`op run`, Connect, Environments) | Environment at launch, or a local file that exists only while read |
| Bitwarden Secrets Manager (`bws run`), Doppler, Infisical | Environment at launch from a token |
| HashiCorp Vault, OpenBao | Agent writes files or mints short-lived credentials |
| SOPS with age, dotenvx | Encrypted file in the repo, decrypted at start |
| systemd credentials | The service manager passes files only that unit can read; can be sealed to the machine's TPM |
| varlock (bought by Cloudflare, December 2026), fnox, Teller | Schema or config that pulls from a store at start |

**The other "Ward".** The closest match to what you described is `aiWardsh/aiward`: Rust, AGPL-3.0, about a dozen stars, an encrypted `.env.vault` and a `ward run` command. Confidence that this is the one you saw is medium to low. Because it is AGPL, take ideas only and copy no code. The name is crowded: several projects ship a `ward` binary, and `ward` and `ward-cli` are taken on crates.io and npm. `ward-mcp` is free on both. No trademark search has been done (P8.4).

**Honest limit.** Root on the box, and the program that uses the secret, can always read it. What can be removed is the file at rest, the long-lived copy, and silent use.

**Gaps and plan.** Package the broker as `wardd` (P7.1). Hand secrets to systemd over a root-only socket (P7.2). A `.env.ward` file that holds references, not values, with `ward run` as the fallback (P7.3). Files on a memory disk for containers (P7.4). Rotation and an off-box log (P7.5). And a step for this week that needs no Ward at all (P7.0).

## 14. Release and assurance

**What Ward does.** Gate builds, signed binaries, a threat model, a crypto review pack. No independent review has happened and no reviewer is chosen.

**What others do.** Bitwarden and 1Password publish repeated third-party audits and run bounties. KeePassXC has an ANSSI visa. Proton Pass published a 2026 audit. Bitwarden's npm CLI was compromised in April 2026, which is why supply-chain proof now matters as much as code review.

**Behind.** Independent audit (P2.5, P8.2). Reproducible builds, a software bill of materials and build provenance (P8.1). A regression register that covers the bugs actually found (P0.2). Public, accurate security claims (P8.3). Device journeys on every platform before release (P8.6). The deploy job fetching Wrangler outside the reviewed lockfile while the Cloudflare token is present, and publishing without re-checking the downloaded files (S15, S21, P0.7).

---

## US government cryptographic standards

**What you most likely saw.** Executive Order 14412 on post-quantum cryptography, signed 22 June 2026, back in the news after a joint White House, NSA and CISA statement on 2 December 2026. It is an executive order, not an act of Congress. Confidence about 60%; the other candidates are the December statement itself and NIST IR 8547, final on 27 October 2026.

**What they say.**

| Instrument | Requirement | Applies to |
|---|---|---|
| EO 14412 and OMB M-26-15 | Post-quantum key exchange by end of 2030, signatures by end of 2031, on high value assets and high impact federal systems | Federal agencies; contractors through a rule not yet proposed |
| NIST IR 8547 | RSA, ECDSA, EdDSA and elliptic-curve Diffie-Hellman deprecated after 2030, disallowed after 2035. ML-KEM-768 is the default replacement | Federal use; everyone else treats it as the reference |
| FIPS 203, 204, 205 (August 2024) | ML-KEM, ML-DSA, SLH-DSA | The approved post-quantum algorithms |
| CNSA 2.0 | Post-quantum for national security systems from 2027 | Defence and intelligence |
| NIST SP 800-63B-4 (July 2025) | Password managers and autofill must be allowed; synced passkeys can reach AAL2 | Federal identity systems |

**Does any of it bind Ward?** No. Ward is a free open-source consumer product, and nothing in US cryptographic standards is mandatory for it. It would matter if Ward were sold to the federal government.

**Are we behind?** On one real point.

| Part of Ward | Position |
|---|---|
| XChaCha20-Poly1305, 256-bit keys, HKDF-SHA-256, Argon2id | Not affected by quantum computers. Leave alone. Note that neither XChaCha20-Poly1305 nor Argon2id is NIST-approved, so Ward can never say "FIPS validated" with them |
| X25519 key wraps in the sync log | **Exposed.** Whoever holds a copy of the server log can wait for a quantum computer, unwrap the collection keys and read items, without the password or Secret Key. `pack-v2/06_Decisions_and_Risks.md:17` says the owner's own path is unaffected; for a synced vault that sentence is wrong |
| Ed25519 signatures, ES256 passkeys | Not urgent. Forging needs a quantum computer at the moment of use. The format must still allow a new algorithm |
| TLS | Not checked. Hybrid TLS protects only the wire, not a stored log |

**What peers have done.** 1Password: hybrid TLS in all clients (September 2026), post-quantum passkeys (October 2026; ML-DSA, per its launch post, which I could not open), full migration aimed at 2027. Bitwarden: ML-DSA signing keys for new accounts; hybrid ML-KEM sharing planned for 2027. Signal, OpenSSH and age already ship ML-KEM-768 hybrids. No password manager was found to have confirmed post-quantum vault sharing yet, so doing it before the freeze puts Ward ahead.

**What to do** (P2.1, P2.2): put a suite identifier in every wrap, roster entry, signature and KDF header; move the three wraps to HPKE with the X25519 plus ML-KEM-768 hybrid in the first frozen format, because a later upgrade cannot protect what was already recorded. The Rust crates for this are unaudited, so the outside reviewer signs off the choice or Ward ships HPKE with suite identifiers only and says the gap remains.

**One European item.** The EU Cyber Resilience Act lists password managers as an "important" product class, with main duties from 11 December 2027. Commission guidance suggests unmonetised open source is generally outside it and that charging changes this. Treat that as a flag to check with a lawyer if Ward is ever sold, not as a legal conclusion.

**An accurate public statement** (the hybrid sentence only once it ships): "Ward is not FIPS 140-3 validated and claims no compliance with CNSA 2.0, EO 14412 or NIST SP 800-63. XChaCha20-Poly1305 and Argon2id are not NIST-approved algorithms. Keys sent between devices use a hybrid of X25519 and ML-KEM-768. Device signatures and passkeys are not yet post-quantum. Ward has not been independently audited."

---

## Closed products: what they have that Ward lacks

Sources for every outside claim are in [04-SOURCES.md](04-SOURCES.md). NordPass's sites refuse automated readers; a second reader checked its support articles and found the rows right except native desktop autofill, now corrected to No.

| Feature | 1Password | NordPass | Ward today | Bridge that keeps Ward local-first | Plan |
|---|---|---|---|---|---|
| Save and update prompts in the browser | Yes | Yes | No | Rules in the engine; prompt drawn by the extension | P3.3 |
| Fill on page load or one click | Yes | Yes ("instant login") | Click only, by decision 18 | Keep the deliberate click; add a keyboard shortcut | P3.3 |
| One-time-code storage and fill | Yes | Yes | Stored; not filled | Engine releases the code with the password | P3.3, P4.2 |
| Cards and addresses fill | Yes | Yes | Templates only | Same match rules, new field maps | P5.5 |
| Item types | 22 | Passwords, passkeys, notes, cards, personal info, documents | 20 in core; 1 editable | Generate forms from the Rust templates | P5.1 |
| Documents with expiry reminders | Yes: Watchtower flags cards, memberships and licences expiring within 2 months | Yes | No | Attachment plus a date field; reminder computed on device | P5.11 |
| Share one item by link | Yes | Yes, 1 hour to 30 days | No | Item sealed to a key in the link's fragment; stored on the user's Worker; expires there | P5.6 |
| Emergency access | Via family recovery | Yes, 7-day wait | No | Key sealed to the contact; the user's Worker enforces a cancellable delay | P5.7 |
| Family or team vaults | Yes | Yes | No | Collection keys wrapped to other accounts; needs the frozen format | P5.8 |
| Password health | Watchtower | Password Health | Core has it; no screen | Computed on device | P5.4 |
| Breach monitoring | Yes | Data Breach Scanner | Opt-in password check | Have I Been Pwned range query, which sends only a hash prefix | P5.4 |
| Email masking | Fastmail tie-in | Yes | Crate exists, unpinned | The user's own SimpleLogin or Addy.io key | P5.3 |
| Password history | Yes | Last 10 | Revisions kept; no screen | Already in the store | P5.2 |
| Travel mode | Yes | No | In core | Screen only | P5.10 |
| Autofill in native desktop apps | Universal Autofill | No | Windows quick fill only | Quick access plus auto-type | P3.5 |
| OS passkey provider everywhere | Yes | Mostly | Nowhere proven | See subsystem 8 | P4 |
| Agent and developer tools | `op run`, service accounts, Environments, local MCP, "for Agents" | A CLI | MCP built, not proven | See subsystems 12 and 13 | P6, P7 |
| SSH agent | Yes | No | Per-agent socket only | System agent, signature-only | P6.7 |
| Apple Watch unlock | Yes | No | No | OS companion policy | P5.9 |
| Independent audits, bounty | Yes | Yes | No | Nothing to bridge; do it | P2.5, P8.2 |
| Price | $47.88 a year | Paid tiers | Free; the user pays Cloudflare nothing on the free plan if CPU fits | | |

### Dashlane, Keeper and Apple Passwords

Added 29 December 2026. The first reader could not open Dashlane's help centre; a second reader (Gemini) filled the gaps from vendor pages, and those cells are its reading, not mine. Links are in [04-SOURCES.md](04-SOURCES.md).

| Feature | Dashlane | Keeper | Apple Passwords | Ward today |
|---|---|---|---|---|
| Save and update prompts | Yes | Yes, with a password-change wizard | Yes | No |
| Fill trigger | Click | Click by default; on page load is opt-in per record | Tap | Click only |
| One-time codes | Generates; fill ? | Stores and fills | Stores and fills | Stored; not filled |
| Cards and addresses fill | Yes | Yes | Through Safari, Wallet and Contacts, not the Passwords app | Templates only |
| Item types | Logins, passkeys, notes, IDs, cards, bank accounts, personal info, Wi-Fi, secrets | About 20, including SSH key, server, database, licence | Passwords, passkeys, codes, Wi-Fi | 20 in core; 1 editable |
| Share one item by link | Yes, one view or 24 hours | Yes, 1 hour to 90 days (custom up to 180), locked to the first device | No | No |
| Emergency access | No; retired, replaced by a manual export | Yes, up to 5 contacts, delay up to 3 months | No | No |
| Shared vaults | Family, 10 members | Shared folders; family, 5 users | Shared groups | No |
| Password health | Yes | Yes | Weak and reused alerts | Core has it; no screen |
| Breach monitoring | Yes, up to 5 addresses | Paid add-on | Known leaks of saved passwords | Opt-in password check |
| Email masking | No | ? | Hide My Email, with paid iCloud+ | Crate exists, unpinned |
| Password history | Yes, per item, all plans | Yes, paid plans | Yes | Revisions kept; no screen |
| Autofill in native desktop apps | No; desktop apps retired | Yes, Windows and Mac hotkeys | Yes, in Mac apps that support it | Windows quick fill only |
| OS passkey provider | iPhone and Android; desktop through the browser | iPhone 17+ and Android 14+; desktop ? | iPhone and Mac | Nowhere proven |
| Agent and developer tools | CLI; an MCP that reads audit logs only | CLIs, Secrets Manager, MCP server, SSH agent (business plans) | None found | MCP built, not proven |
| Watch | Codes only; no vault unlock | Apple Watch codes; Wear OS approval | Watch unlocks the Mac | No |
| Audits, bounty, paper | SOC 2, ISO 27001, pen-test summary, bounty, white paper | SOC 2, ISO 27001, FIPS 140-3, quarterly pen tests, bounty | Bounty; platform security guide | None |
| Encryption | Argon2d, AES-256-CBC with HMAC; ML-DSA passkey option | PBKDF2 at 1,000,000 rounds, AES-256-GCM; ML-KEM on the transmission key, rolling out | End to end, AES-256-GCM; no post-quantum statement for Keychain | Argon2id plus Secret Key, XChaCha20-Poly1305; no post-quantum wrap yet |
| Price a year | About $65 ($5.42 a month billed yearly; family $8.13 a month, about $98), as its pricing page showed me | $39.99 (family $84.99); other trackers show $42.99 | Free | Free |
| Linux and browsers | Linux listed, detail ? | Linux, and six browsers | No Linux, no Android; Windows through browser extensions | Chrome on Mac and Windows |

What these three add to the picture:

- **Keeper is the closest closed rival to Ward's agent plans.** It already ships a secrets manager, an MCP server and an SSH agent, on business plans. Ward's "use, never see" default is still stricter than what its page describes.
- **Keeper's share links are locked to the first device that opens them.** Worth copying into P5.6.
- **Apple is the free baseline every Mac and iPhone user already has.** It has no share links, no emergency access, no Linux or Android and no developer tools. Those are the reasons someone would pick Ward over it.
- **Ward's key derivation is stronger on paper than all three**, and it is the only one of the four with no outside audit.
- **None of the three changes the plan's order.** Each gap in the table is already a step in Phase 3, 4, 5 or 6.

**Skip on purpose:** a bundled VPN, virtual payment cards, enterprise directory sync, automatic password change on sites, and matching all 22 of 1Password's item types.

---

## What else you are missing

You listed native passkeys and biometrics on every OS, secure notes, addresses and cards. The full list a user of 1Password or NordPass would expect, with anything not yet named above:

| Area | Items |
|---|---|
| Daily use | Save and update prompts; one-time codes; password history; favourites; tags and folder filters; search inside notes and custom fields |
| Getting in | Sign in on a second browser; passcode and PIN fallback wherever biometrics are offered; a choice of auto-lock time; Apple Watch unlock |
| Getting out | Encrypted export and restore; credential transfer to another manager, passkeys included |
| Other people | Share links; emergency access; family vaults |
| Safety net | Recovery code issued at sign-up; device list with one-tap revoke that truly cuts the device off (S8); an activity log the user can read |
| OS surfaces | Provider onboarding (detect whether Ward is switched on and deep-link to the setting); behaviour while locked and while offline inside every prompt; passkey signals and automatic upgrade |
| Beyond passwords | SSH keys with a system agent; API credentials for agents; server secrets; Wi-Fi; software licences; documents with reminders |
| Trust | Outside audit; reproducible builds; a white paper; a public statement of what the server can see |
| Reach | Firefox and Safari; Linux; accessibility of every prompt (screen reader, keyboard, large text); languages other than English |
| Push | Something to wake the phone for approvals and fast sync. This is the one place a fully user-owned design needs a small shared service, because Apple and Google deliver notifications only for the app's publisher |
