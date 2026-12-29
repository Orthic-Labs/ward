# Ward: sources for the comparison

Checked 29 December 2026 by two research readers; neither was me. I opened two of their sources myself (the clickjacking write-up and Keeper's share-link page) and both matched. The rest is their reading, mostly through a tool that summarises pages, so check the wording at the link before quoting any of it.

"Line" is the line in `02-SUBSYSTEMS.md` as it stood before the corrections below were applied. Line numbers in the big table are therefore stale, and its verdicts are superseded where the next section says so.

## Second check, by Gemini, and what it overturned

Adrian ran a Gemini review of this folder against primary vendor documents. It found the first readers had often opened only a repository front page or an index. I opened the sources marked "opened by me"; the rest is Gemini's reading.

| Claim | First readers said | Gemini found | Opened by me | Change |
|---|---|---|---|---|
| AliasVault: passkey PRF unlock, no rollback protection, audit due January 2027 | Not found | All three are in its Security Whitepaper v0.6 (https://docs.aliasvault.com/security-whitepaper/) | Yes: §13.2 "Vault freshness is not verified ... By design"; audit "expected before the end of January 2027"; passkey PRF key for quick unlock | Restored as fact. My downgrade was wrong |
| 1Password document expiry reminders | Not found | Watchtower flags expiring items (https://support.1password.com/watchtower/) | Yes: cards, memberships and licences expiring within 2 months | Restored to Yes |
| 1Password post-quantum passkeys use ML-DSA | Post does not name the algorithm | Its 20 October 2026 launch post names ML-DSA | No: I could not find the post | Wording restored, marked as not opened by me |
| Bitwarden new accounts use XAES-GCM | Confirmed | Vault items are still AES-256-CBC with HMAC; XAES-256-GCM is the next step | Yes: its 7 December post says it "is moving from AES-256-CBC with HMAC-SHA256 to XAES-256-GCM" | Corrected |
| Proton Pass keys are "OpenPGP-derived" | Partly | Random AES-256-GCM keys, wrapped with OpenPGP for sharing; Recurity audit May 2026; credential exchange on its roadmap | No | Corrected |
| 1Password Agentic Autofill approval lasts until the app locks | Partly | Up to 30 days per approved item | No | Corrected |
| NordPass rows | Not opened | 19 of 20 right; native desktop autofill is No, not Limited | No | Corrected |
| Dashlane: password history, emergency access, aliases, prompts | Partly or unknown | Per-item history on all plans; emergency access retired; no aliases; prompts yes | No | Cells replaced |
| Dashlane price | $64.99 (family $97.90), from the App Store | $59.88 direct (family $89.88) | Yes: its pricing page (https://www.dashlane.com/pricing-personal) showed $5.42 and $8.13 a month billed annually, about $65 and $98 | Gemini's figure not applied; the page's is. Prices may differ by region |
| Keeper share links | 1 hour to 90 days | Custom up to 180 days | Seen in the first reader's own notes | Corrected |
| Apple cards and addresses | "Yes, in Safari" | Held by Safari, Wallet and Contacts, not the Passwords app; Mac app autofill yes | No | Corrected |
| EU CRA guidance C(2026) 6013 dated 17 November 2026 | From a search result | Published 27 July 2026 | No | Date below is wrong; use 27 July 2026, unopened |

Gemini also found, correctly, that my first correction pass was incomplete: I changed one mention of a claim and left the same claim stated as fact elsewhere in the file, and I left the index saying nothing had been run or committed. Both are fixed in this revision.

## What the check changed in the comparison

| Claim | Result | Change made |
|---|---|---|
| Bitwarden now requires the master password on first unlock after a restart | Contradicted: required from August 2025, optional again since release 2025.11 | Reworded as a setting |
| A researcher showed the extension clickjacking attack in January 2026 | Contradicted: published 9 August 2025 at DEF CON 33, updated January 2026 | Date corrected |
| AliasVault: passkey PRF unlock, a stated lack of rollback protection, an audit due January 2027 | Not found on its repository page | Marked unconfirmed |
| The iOS extension has about 120 MB of memory | No Apple source; a third-party figure | Marked as third-party |
| A Windows Hello `KeyCredential` signs but does not decrypt | Partly: it has no decrypt call, but it can derive a shared secret | Reworded |
| 1Password has document expiry reminders | Not found: its page shows expiry fields, no reminder | Marked unconfirmed |
| "Only" Infisical and 1Password match "use, never see" | Not verified; fnox also describes a credential proxy | "Only" removed |
| The federal deadlines apply to high-value systems | Partly: high value assets and high impact systems | Scope widened |
| The "nobody else does this" claims (mandatory Secret Key, user-owned Cloudflare setup, post-quantum sharing) | Cannot be proven by a search | Left in, now worded as "none found" |
| NordPass rows | Its sites refuse automated readers; search results agree with the rows | Still marked unconfirmed |

## Every outside claim in the comparison

| Line | Claim (shortened) | Verdict | Source URL opened | Source date | Note |
|---|---|---|---|---|---|
| 40 | Bitwarden new accounts since Nov 2026: Argon2id, XAES-GCM, ML-DSA-44 | confirmed | https://bitwarden.com/help/bitwarden-security-white-paper/ | none seen | The 7 Dec blog still lists XAES-256-GCM as a next step |
| 40 | Sharing still RSA; hybrid ML-KEM in 2027 | confirmed | https://bitwarden.com/blog/delivering-post-quantum-cryptography/ | 7 Dec 2026 | |
| 40 | Many published audits | confirmed | https://bitwarden.com/help/bitwarden-security-white-paper/ | none seen | At least yearly |
| 40 | ETH Zurich: 12 attacks | confirmed | https://thehackernews.com/2026/02/study-uncovers-25-password-recovery.html | 16 Feb 2026 | Secondary. "Drove the rewrite" not checked |
| 41, 248 | KeePassXC has an ANSSI visa | confirmed | https://keepassxc.org/blog/2025-11-23-2.7.11-released/ | 24 Nov 2025 | Covers 2.7.9 on Windows only (CSPN, 17 Nov 2025, valid 3 years) |
| 41 | KDBX4: Argon2, AES or ChaCha20, one file key | not found | not checked | | The user guide text retrieved did not show it |
| 42 | Proton Pass: OpenPGP-derived keys per vault and item | partly | https://proton.me/blog/proton-pass-security-model | none seen | Per-vault and per-item AES-256-GCM keys; page does not name OpenPGP |
| 42, 248 | Proton Pass: Recurity audit 2026 | not found | not opened: https://proton.me/blog/proton-pass-audit-2026 | | Fetches failed; search snippet only supports it |
| 43, 75 | AliasVault: passkey PRF unlock; states no rollback protection; audit due Jan 2027 | not found | https://github.com/aliasvault/aliasvault | none seen | None of the three appears. Argon2id is only a topic tag. PRF is not mentioned; passkeys are listed as in progress |
| 44 | gopass: age or GPG; no formal audit found | confirmed | https://github.com/gopasspw/gopass | none seen | GPG is default, age is "experimental". The page shows no audit |
| 44, 279 | age has native ML-KEM-768 hybrid | confirmed | https://github.com/FiloSottile/age | v1.3.0+ | |
| 45 | 1Password Secret Key and white paper | confirmed | https://agilebits.github.io/security-design/ | 28 Oct 2026 | Contents page only |
| 45, 279 | 1Password: hybrid TLS in all clients (Sept 2026); migration aimed at 2027 | confirmed | https://1password.com/blog/what-nsas-post-quantum-guidance-means-for-1password-customers | 4 Dec 2026 | |
| 45, 168, 279 | 1Password ML-DSA passkeys (Oct 2026) | partly | same | 4 Dec 2026 | Says post-quantum passkeys in Oct 2026; does not name ML-DSA for them |
| 45, 248 | 1Password repeated audits and bounty | not found | not checked | | |
| 47 | No open-source product has a mandatory Secret Key | not found | not checked | | Universal negative |
| 61 | curve25519-dalek 5.0.0 advisory: x86_64 AVX-512 only, X25519 unaffected | confirmed | https://rustsec.org/advisories/RUSTSEC-2026-0620.html | 29 Nov 2026 | Needs AVX-512 build flags. Fixed in 5.1.0. `ed25519-dalek` may be affected |
| 67 | KeePassXC is one sealed file | confirmed | https://github.com/keepassxreboot/keepassxc | none seen | |
| 67 | Bitwarden, Proton, AliasVault local caches; none keeps full revision history | not found | not checked | | |
| 75 | Bitwarden pushes changes live | confirmed | https://bitwarden.com/blog/live-sync/ | none seen | |
| 75 | Proton pushes; neither detects server rollback | not found | not checked | | |
| 75 | Passbolt and Psono are server-based | confirmed | https://github.com/passbolt/passbolt_docker ; https://doc.psono.com/admin/installation/install-psono-ce.html | none seen | |
| 75 | Padloc syncs sealed blobs | not found | https://github.com/padloc/padloc | none seen | Only an end-to-end encryption tag and a server package; no sync design |
| 75 | KeePassXC leaves sync to a file service | confirmed | https://github.com/keepassxreboot/keepassxc | none seen | |
| 85 | Workers free plan: 10 ms CPU | confirmed | https://developers.cloudflare.com/workers/platform/limits/ | none seen | |
| 91 | Cloudflare API does not allow browser calls | not found | not opened | | Search found no official statement |
| 93 | Bitwarden, Passbolt, Psono self-hosting means containers | confirmed | https://bitwarden.com/help/install-on-premise-linux/ ; the two URLs at line 75 | none seen | Psono docs also mention bare metal (search only) |
| 93 | Nobody else does this Cloudflare setup | not found | not checked | | Universal negative |
| 109 | Bitwarden and Proton web vaults are full clients | not found | not checked | | |
| 117 | Bitwarden stays in tray, starts at login | confirmed | https://bitwarden.com/help/app-settings/ | none seen | Start at login: Windows and Linux only; macOS not listed. Proton and KeePassXC not checked |
| 117, 217 | KeePassXC auto-type and SSH agent | confirmed | https://github.com/keepassxreboot/keepassxc | none seen | |
| 117 | Bitwarden now requires master password on first unlock after restart | contradicted | https://heise.de/-11079799 ; https://bitwarden.com/help/app-settings/ | heise: 2025.11 release, date not captured | Required from Aug 2025, optional again since 2025.11 (Windows). It is a setting |
| 136 | Extensions: full clients, save/update, TOTP, cards, Firefox, Safari | partly | https://bitwarden.com/help/storing-passkeys/ | none seen | Only passkey create/use confirmed, for Bitwarden. Rest not checked |
| 136 | KeePassXC-Browser is thin, talks to desktop, saves, updates, fills codes | partly | https://github.com/keepassxreboot/keepassxc-browser | none seen | Desktop connection confirmed; save, update and codes not on the page |
| 136 | In January 2026 a researcher showed the clickjacking attack | contradicted | https://marektoth.com/blog/dom-based-extension-clickjacking/ | published 9 Aug 2025, updated 14 Jan 2026 | Disclosed Aug 2025 (DEF CON 33) |
| 136 | Bitwarden, Proton Pass, NordPass, Dashlane, KeePassXC-Browser shipped fixes | confirmed | same | fixes Feb 2024 to Nov 2025 | 1Password and LastPass still listed vulnerable. The page's conclusion section disagrees with its fix list |
| 156 | iOS password and passkey provider 17+ | confirmed | https://developer.apple.com/tutorials/data/documentation/authenticationservices/aspasskeycredentialrequest.json | none seen | |
| 156 | iOS 18: one-time codes, text insert, passkey upgrade | confirmed | https://developer.apple.com/videos/play/wwdc2024/10125/ | WWDC24 | Features confirmed; version inferred from the iOS 18 session |
| 156 | iOS 26.2: save-password and generate requests | confirmed | https://developer.apple.com/tutorials/data/documentation/authenticationservices/assavepasswordrequest.json ; .../asgeneratepasswordsrequest.json | none seen | |
| 156, 186 | iOS 26: app-to-app transfer including passkeys | confirmed | https://developer.apple.com/videos/play/wwdc2025/279/ | WWDC25 | |
| 156, 159 | Proton, Bitwarden, 1Password ship mobile providers | partly | https://bitwarden.com/help/storing-passkeys/ | none seen | Bitwarden only |
| 157 | macOS provider framework, 14+ for passkeys | confirmed | the `aspasskeycredentialrequest.json` URL above | none seen | |
| 157 | Developer ID works with entitlement and profiles; 1Password (2026) | not found | not checked | | |
| 158 | Windows 11 plug-in passkey provider, Hello verification | confirmed | https://learn.microsoft.com/en-us/windows/apps/develop/security/third-party | 28 Feb 2026 | |
| 158 | Since Nov 2025 update; must be packaged | partly | same | | Neither is on the page; news snippets only support both |
| 158 | 1Password and Bitwarden ship it | partly | https://bitwarden.com/help/storing-passkeys/ | none seen | Bitwarden confirmed (appx or Store build) |
| 159 | Credential Manager 14+ | confirmed | https://developer.android.com/identity/sign-in/credential-provider | none seen | |
| 159 | Autofill service 8+ | confirmed | https://developer.android.com/identity/autofill/autofill-services | none seen | |
| 159 | Chrome third-party autofill since 135 | confirmed | https://android-developers.googleblog.com/2025/02/chrome-3p-autofill-services-update.html | Feb 2025 | Stable 1 Apr 2025; user must turn it on |
| 160 | Linux has no system passkey provider; 1Password uses extension | not found | not opened: https://fosdem.org/2026/schedule/event/credentials-for-linux-bringing-passkeys-to-linux | | Search snippets support the first part |
| 162 | iOS extension has about 120 MB | not found | not opened: https://keepassium.com/articles/autofill-memory-limits/ | | Third-party figure; no Apple source found |
| 162 | `.biometryCurrentSet` no passcode fallback; `.userPresence` has it | confirmed | https://developer.apple.com/tutorials/data/documentation/security/secaccesscontrolcreateflags/userpresence.json (and `biometrycurrentset.json`) | none seen | |
| 162 | Windows `KeyCredential` signs but does not decrypt | partly | https://learn.microsoft.com/en-us/uwp/api/windows.security.credentials.keycredential | 30 Mar 2026 | No decrypt method, but it lists `RequestDeriveSharedSecretAsync`, so it is not sign-only |
| 168 | Bitwarden, Proton, 1Password sync passkeys everywhere | partly | https://bitwarden.com/help/storing-passkeys/ | none seen | Bitwarden only |
| 168 | WebAuthn L3 Recommendation Aug 2026: signal API, related origins | confirmed | https://www.w3.org/TR/webauthn-3/ | 25 Aug 2026 | |
| 168 | L3 adds conditional create | partly | same, plus the WWDC24 URL | | Not seen in the spec text retrieved; WWDC24 shows it in browsers |
| 178 | Bitwarden Send | confirmed | https://bitwarden.com/help/send/ | none seen | |
| 178 | Other Bitwarden and Proton features (aliases, emergency access, Monitor) | not found | not checked | | |
| 186 | CXF a Proposed Standard, Aug 2025 | confirmed | https://fidoalliance.org/specs/cx/cxf-v1.0-ps-20250814.html | 14 Aug 2025 | A Mar 2026 errata exists (search only) |
| 186 | Android transfer: Google PM, 1Password, Bitwarden, Dashlane | confirmed | https://9to5google.com/2026/09/10/android-passkey-password-transfer/ | 10 Sep 2026 | Secondary |
| 186 | Proton lists Android transfer as planned | not found | same | | Proton is not mentioned |
| 198 | 1Password CLI: per terminal, 10 min idle, 12 h max | confirmed | https://www.1password.dev/cli/app-integration-security | none seen | App lock also revokes |
| 198 | Service accounts need no approval | confirmed | https://www.1password.dev/service-accounts/ | none seen | |
| 199 | Environments MCP: names only, per client until lock | confirmed | https://www.1password.dev/environments/mcp-server | none seen | |
| 199 | Agentic Autofill: same approval scope | partly | not opened | | Search snippets say approval is per browser task, not until lock |
| 200 | Bitwarden Agent Access: returns fields or injects env | confirmed | https://github.com/bitwarden/agent-access | none seen | |
| 200 | Blog says per credential; README shows no step | confirmed | https://bitwarden.com/blog/introducing-agent-access-sdk/ ; same README | 24 Mar 2026 | Early alpha |
| 201 | Proton: scoped, expiring token; reads value; 2 h; reason; monitoring | confirmed | https://protonpass.github.io/pass-cli/commands/agent/ | none seen | Token lifetime 1 h to 1 year; session 2 h |
| 202 | Infisical Agent Vault proxy swaps credential; egress rules | confirmed | https://infisical.com/docs/documentation/platform/agent-vault/how-it-works | none seen | |
| 203 | GitHub Apps mint short-lived narrow tokens | confirmed | https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app | none seen | 1 hour |
| 203, 233 | Vault and OpenBao agents write files; Vault short-lived credentials | confirmed | https://developer.hashicorp.com/vault/docs/agent-and-proxy/agent ; https://openbao.org/docs/agent-and-proxy/agent/ | none seen | |
| 205 | Only Infisical proxy and 1Password fill match "use, never see" | not found | not checked | | fnox also describes a credential proxy (https://github.com/jdx/fnox), which challenges "only" |
| 217 | 1Password has an SSH agent | confirmed | https://www.1password.dev/ssh/agent/ | none seen | |
| 231 | 1Password local env file exists only while read | confirmed | https://www.1password.dev/environments/local-env-file/ | none seen | Named pipe; Mac and Linux only; after approval any process can read until lock |
| 231 | `op run` and Connect | not found | not checked | | |
| 232 | `bws run` injects env from a token | confirmed | https://bitwarden.com/help/secrets-manager-cli/ | none seen | |
| 232 | Doppler, Infisical do the same | partly | https://docs.doppler.com/docs/accessing-secrets ; https://infisical.com/docs/cli/commands/run | none seen | Doppler env injection confirmed; Infisical's injection section was not reached |
| 234 | SOPS with age, dotenvx: encrypted file decrypted at start | confirmed | https://github.com/getsops/sops ; https://dotenvx.com/docs/ | none seen | SOPS page confirms age, not decrypt-at-start |
| 235 | systemd credentials: unit-only files, TPM sealing | confirmed | https://systemd.io/CREDENTIALS/ | none seen | |
| 236 | varlock bought by Cloudflare, Dec 2026 | confirmed | https://blog.cloudflare.com/varlock-joins-cloudflare/ | 2 Dec 2026 | |
| 236 | fnox, Teller pull from a store at start | confirmed | https://github.com/jdx/fnox ; https://github.com/tellerops/teller | none seen | |
| 238 | `aiWardsh/aiward` details; crate and npm name availability | not found | not checked | | Excluded: the queries would contain the product name |
| 248 | Bitwarden runs a bounty | partly | the white paper URL | | It names a HackerOne disclosure programme |
| 249 | Bitwarden npm CLI compromised Apr 2026 | confirmed | https://community.bitwarden.com/t/bitwarden-cli-2026-4-0-infected-with-malware/96126 | 22-23 Apr 2026 | |
| 256 | EO 14412, 22 June 2026, an executive order | confirmed | https://www.govinfo.gov/content/pkg/FR-2026-06-25/pdf/2026-12909.pdf | 25 Jun 2026 | |
| 256 | Joint White House, NSA, CISA statement, 2 Dec 2026 | confirmed | https://www.whitehouse.gov/wp-content/uploads/2026/12/Encryption-Statement.pdf | 2 Dec 2026 | From ONCD, NSA and CISA |
| 257 | IR 8547 final 27 Oct 2026 | confirmed | https://csrc.nist.gov/pubs/ir/8547/final | 27 Oct 2026 | |
| 262 | Key exchange by end 2030, signatures by end 2031 | partly | the govinfo URL ; https://www.whitehouse.gov/wp-content/uploads/2026/06/M-26-15-Execution-of-the-Migration-to-Post-Quantum-Cryptography.pdf | 22 and 24 Jun 2026 | Covers high value assets AND high impact systems (M-26-15 adds highly sensitive ones) |
| 262 | Contractor rule not yet proposed | not found | not checked | | EO §6(c) set 180 days for a proposed rule, about 19 Dec; secondary snippets say none yet |
| 263 | RSA, ECDSA, EdDSA, ECDH deprecated after 2030, disallowed after 2035; ML-KEM-768 default | confirmed | https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf | Oct 2026 | |
| 264 | FIPS 203, 204, 205, Aug 2024 | confirmed | https://csrc.nist.gov/pubs/fips/203/final (also `/204/final`, `/205/final`) | 13 Aug 2024 | |
| 265 | CNSA 2.0 for national security systems from 2027 | confirmed | https://postquantum.com/cnsa-2-0/2027-procurement-gate/ | none seen | Secondary; new acquisitions from 1 Jan 2027, with waivers |
| 266 | SP 800-63B-4 (July 2025): managers and autofill allowed; synced passkeys AAL2 | confirmed | https://csrc.nist.gov/pubs/sp/800/63/b/4/final ; https://pages.nist.gov/800-63-4/sp800-63b.html | 31 Jul 2025 | |
| 274 | XChaCha20-Poly1305 and Argon2id not NIST-approved | not found | the IR 8547 PDF | Oct 2026 | No explicit statement; neither appears in its approved tables. CMVP list not opened |
| 274, 276 | Symmetric crypto not the quantum problem; signatures only at time of use | confirmed | the IR 8547 PDF (§3.1.2, §4.1.3) | Oct 2026 | |
| 279 | Bitwarden ML-DSA signing keys for new accounts; ML-KEM sharing 2027 | confirmed | the Bitwarden blog at line 40 | 7 Dec 2026 | |
| 279 | Signal ships ML-KEM-768 hybrid | confirmed | https://signal.org/blog/spqr/ | 2 Oct 2025 | |
| 279 | OpenSSH ships it | confirmed | https://www.openssh.org/pq.html | Apr 2025 | Default since 10.0 |
| 279 | No manager has confirmed post-quantum vault sharing | not found | not checked | | Universal negative |
| 283 | CRA: password managers "important" | confirmed | https://prighter.com/resources/laws/cyber-resilience-act/articles/annex-iii | none seen | Class I. Secondary; EUR-Lex text not readable |
| 283 | Main duties from 11 Dec 2027 | partly | not opened | | Search snippets only |
| 283 | Guidance: unmonetised open source outside; charging changes it | confirmed | https://eur-lex.europa.eu/eli/C/2026/6013 | 17 Nov 2026 (from search) | Thin retrieval; read the text before citing |
| 291 | nordpass.com returns 403 | confirmed | https://nordpass.com/plans/ (403) | | Support site also 403 |
| 295-298, 303-306, 308, 310 | 1Password and NordPass feature cells | partly | https://support.1password.com/item-categories/ | none seen | Not checked, apart from rows below. Watchtower, Travel Mode: search only |
| 299 | 1Password has 22 item types | confirmed | https://support.1password.com/item-categories/ | none seen | |
| 299 | NordPass item types | not found | not opened | | |
| 300 | 1Password has document expiry reminders | not found | same | none seen | Page shows expiry fields only, no reminder |
| 300-302, 307 | NordPass reminders, share links 1 h to 30 days, 7-day emergency access, last 10 passwords | not found | not opened: nordpass.com and support.nordpass.com | | Search snippets support all four |
| 309 | 1Password Universal Autofill | confirmed | https://1password.com/features/how-to-use-universal-autofill-on-mac | none seen | Mac only. NordPass "Limited" not checked |
| 311 | 1Password `op run`, service accounts, Environments, MCP, "for Agents"; NordPass CLI | partly | the 1Password URLs at lines 198-199 | none seen | `op run`, "for Agents" and NordPass CLI not opened |
| 312 | SSH agent: 1Password yes, NordPass no | partly | https://www.1password.dev/ssh/agent/ | none seen | NordPass "No" unverified |
| 313 | Apple Watch unlock: 1Password yes, NordPass no | partly | https://support.1password.com/apple-watch-mac/ | none seen | NordPass "No" unverified |
| 314 | Both have audits and bounty | not found | not checked | | |
| 315 | 1Password $47.88 a year | confirmed | https://1password.com/pricing/password-manager | none seen | $3.99 x 12; first-year promo is $2.99 a month |
| 336 | Push only via the app's publisher (Apple, Google) | not found | https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns | none seen | Page text did not load; Google not checked |

**Contradicted**
- Line 117: Bitwarden's master-password-after-restart requirement has been optional again since 2025.11.
- Line 136: the clickjacking research was published in August 2025, not January 2026.

**Not found**
- Line 41: the KDBX4 details were not confirmed.
- Lines 42 and 248: the Proton 2026 audit page would not load.
- Lines 43 and 75: AliasVault's PRF unlock, rollback statement and January 2027 audit are not on its repository page.
- Lines 45, 248 and 314: 1Password and NordPass audits and bounties were not checked.
- Line 47: the Secret Key uniqueness claim was not checked.
- Lines 67, 75 and 109: the local-cache, revision-history, Proton push, rollback-detection and web-vault claims were not checked.
- Line 75: Padloc's sync design is not described on the page opened.
- Line 91: no official statement about Cloudflare API browser calls was found.
- Lines 93, 205 and 279: the "nobody else" claims were not verified.
- Line 157: the Developer ID and 1Password macOS claims were not checked.
- Line 160: the Linux claims rest on unopened sources.
- Line 162: the 120 MB figure has no Apple source.
- Line 178: most Bitwarden and Proton feature claims were not checked.
- Line 186: nothing shows Proton listing Android transfer as planned.
- Line 231: `op run` and Connect were not checked.
- Line 238: the lookups were excluded by your query rule.
- Line 262: the state of the contractor rule was not checked.
- Line 274: no explicit NIST statement on XChaCha20-Poly1305 or Argon2id was found.
- Lines 299-302 and 307: the NordPass claims could not be opened.
- Line 300: 1Password's page shows no expiry reminder.
- Line 336: the push restriction was not verified.

Confidence: medium. Most pages were read through a fetch tool that summarises them, so check exact wording before quoting. Only the four PDFs (EO, M-26-15, IR 8547, joint statement) were read directly.

## Dashlane, Keeper and Apple Passwords

**Source keys** (all opened 29 Dec 2026; a date is the one the page shows)

Dashlane:
- D1 https://www.dashlane.com/security (© 2026)
- D2 https://apps.apple.com/us/app/id517914548
- D3 https://www.dashlane.com/blog/december-2026-whats-new
- D4 https://www.dashlane.com/blog/mar-2026-whats-new
- D5 https://www.security.org/password-manager/dashlane/ (secondary, 17 Apr 2026)
- D6 https://cli.dashlane.com/
- D7 https://www.dashlane.com/blog/10-tips-for-using-the-extension-from-a-dashlane-employee/1000 (updated 8 Oct 2024)
- D8 https://trust.dashlane.com/
- D9 https://www.dashlane.com/security/researchers
- D10 https://www.dashlane.com/download
- D11 https://www.dashlane.com/blog/dashlane-web-first (updated 16 Jan 2024)
- D12 https://www.dashlane.com/pricing-personal
- D13 https://www.dashlane.com/blog/dashlane-passkey-support-android (updated 17 Jun 2025)

Keeper:
- K1 https://docs.keeper.io/en/user-guides/browser-extensions
- K2 https://docs.keeper.io/en/user-guides/record-types
- K3 https://docs.keeper.io/en/user-guides/one-time-share
- K4 https://docs.keeper.io/en/user-guides/emergency-access
- K5 https://docs.keeper.io/en/user-guides/web-vault
- K6 https://docs.keeper.io/en/user-guides/breachwatch
- K7 https://docs.keeper.io/en/user-guides/ios
- K8 https://docs.keeper.io/en/user-guides/android
- K9 https://docs.keeper.io/en/user-guides/keeperfill-for-apps
- K10 https://docs.keeper.io/en/user-guides/passkeys
- K11 https://docs.keeper.io/keeperpam/secrets-manager/integrations/ai-agents
- K12 https://docs.keeper.io/keeperpam/commander-cli/command-reference/connection-commands/ssh-agent
- K13 https://www.keepersecurity.com/security.html (© 2026)
- K14 https://www.keepersecurity.com/blog/2026/11/19/what-is-keeper-security/
- K15 https://docs.keeper.io/en/user-guides/system-requirements
- K16 https://www.security.org/password-manager/keeper/ (secondary, 17 Apr 2026)
- K17 https://www.keepersecurity.com/pricing/personal-and-family.html

Apple:
- A1 https://support.apple.com/en-us/120758
- A2 https://support.apple.com/guide/iphone/automatically-fill-in-verification-codes-ipha6173c19f/ios
- A3 https://support.apple.com/guide/iphone/automatically-fill-in-forms-iphccfb450b7/ios
- A4 https://support.apple.com/guide/iphone/view-password-history-iphfe5b109b1/ios
- A5 https://support.apple.com/guide/iphone/share-passwords-iphe6b2b7043/ios
- A6 https://support.apple.com/en-us/102631 (14 Sep 2026)
- A7 https://www.apple.com/icloud/
- A8 https://support.apple.com/en-us/102442 (13 Jul 2026)
- A9 https://security.apple.com/bounty/
- A10 https://support.apple.com/guide/security/keychain-data-protection-secb0694df1a/web (19 Dec 2024)
- A11 https://support.apple.com/guide/security/icloud-keychain-security-overview-sec1c89c6f3b/web (19 Dec 2024)
- A12 https://support.apple.com/guide/security/quantum-secure-cryptography-apple-devices-secc7c82e533/web (28 Jan 2026)
- A13 https://support.apple.com/guide/icloud-windows/set-up-icloud-passwords-icw2babf5e03/icloud
- A14 https://support.apple.com/guide/certifications/welcome/web (Oct 2026)

### Dashlane
| Feature | Answer | Note | Source URL |
|---|---|---|---|
|1 Save/update prompts|unconfirmed|Opened page only says saving can sometimes fail|D7|
|2 Autofill on load vs click|unconfirmed|Autofill exists; trigger not stated|D7|
|3 TOTP|yes|Generates codes; fill not confirmed on an opened page|D2|
|4 Card/address autofill|yes|Cards, personal info, addresses|D2, D3|
|5 Item types|partial list|Logins, passkeys, secure notes, IDs, cards, personal info, Wi-Fi|D2, D5|
|6 Files, expiry reminders|partial|Secure Notes for documents; file limits and reminders unconfirmed|D2|
|7 Link share with expiry|yes|1 view or 24 h. Same page also says sender picks expiry and access count (conflict). Personal rollout was "coming months" in March|D4, D3|
|8 Emergency access|unconfirmed|Snippet: old feature retired with desktop app; replaced by a protected file|not opened: support.dashlane.com/hc/en-us/articles/4407179219986|
|9 Shared vaults|yes|Family: 10 members, sharing; app lists Collections|D12, D2|
|10 Password health|yes|Score for weak, reused, compromised|D2|
|11 Breach monitoring|yes|Up to 5 email addresses|D2, D5|
|12 Email aliases|unconfirmed|None found|D2|
|13 Password history|partial|Generated passwords, last 30 days (D7); D5 says history is in all plans|D7, D5|
|14 Travel mode|unconfirmed|None found|D2|
|15 Native desktop autofill|no (inferred)|Desktop apps retired; autofill is the extension|D11|
|16 OS passkey provider|iOS yes, Android yes (14+), macOS/Windows partial|Desktop support confirmed via browser only|D13|
|17 Developer/agent tools|partial|CLI and secrets; MCP beta reads audit logs only; no SSH agent found|D6, D3|
|18 Watch/wearable|partial|watchOS 11+ app; watch unlock of vault unconfirmed; Wear OS listed|D2, D10|
|19 Audits, bounty, paper|yes|SOC 2 Type II 2026, ISO 27001, pentest summary; Intigriti; white paper dated 2026-09-03|D8, D9, https://www.dashlane.com/security/white-paper|
|20 Encryption|yes|Argon2d (3 iterations, 32 MB, 2 threads), AES-256-CBC+HMAC, zero-knowledge; ML-DSA passkey options; no vault post-quantum statement found|D1, D3|
|21 Price/year|$64.99; Family $97.90|Conflicts: D5 shows $4.99 and $7.49 a month; D12 shows no figure|D2|
|22 Platforms|partial|iOS 18+, iPadOS, macOS 15+, visionOS, watchOS, Android; Linux listed, detail unconfirmed; browser list unconfirmed|D2, D10|

### Keeper
| Feature | Answer | Note | Source URL |
|---|---|---|---|
|1 Save/update prompts|yes|Both, including a password-change wizard|K1|
|2 Autofill on load vs click|yes, both|Click by default; on load is opt-in per record|K1|
|3 TOTP|yes|Scan or enter, then fill|K1|
|4 Card/address autofill|yes|From fill window; cards also by right-click|K1|
|5 Item types|yes|Login, Payment Card, Contact, Address, Bank Account, File, Photo, Driver's License, Birth Certificate, Database, Server, Health Insurance, Membership, Secure Note, Passport, ID Card, Software License, SSH Key, WiFi, Custom (business)|K2|
|6 Files, expiry reminders|yes / partial|Files (Family includes 10 GB); reminders exist, link to ID expiry dates unconfirmed|K17, K8|
|7 Link share with expiry|yes|1 h to 90 days, custom up to 180 days|K3|
|8 Emergency access|yes|Non-business only; 5 contacts; delay up to 3 months|K4|
|9 Shared vaults|yes|Shared folders; Family 5 users|K5, K17|
|10 Password health|yes|Security Audit score|K5|
|11 Breach monitoring|yes, paid add-on|BreachWatch, $26.99/yr (secondary)|K6, K16|
|12 Email aliases|unconfirmed|None found|K7|
|13 Password history|yes|Record History, paid plans|K7, K8|
|14 Travel mode|no (inferred)|None documented; "Impossible Travel" is a session limit|K5|
|15 Native desktop autofill|yes|Windows and macOS hotkeys; Linux not listed|K9|
|16 OS passkey provider|iOS 17+, Android 14+; macOS/Windows unconfirmed|Desktop app and extension handle passkeys|K10|
|17 Developer/agent tools|yes|CLIs, Secrets Manager, MCP server, agent skills (Business/Enterprise), SSH agent|K11, K12|
|18 Watch/wearable|yes|Apple Watch favorites and codes; Wear OS 5+ 2FA approval|K7, K8|
|19 Audits, bounty, paper|yes|SOC 2 Type 2, ISO 27001, FIPS 140-3, quarterly pentests, Bugcrowd; public encryption model, no white-paper PDF opened|K13|
|20 Encryption|yes|PBKDF2 1,000,000, AES-256-GCM, zero-knowledge; ML-KEM wraps transmission key, gradual rollout|K13|
|21 Price/year|$39.99; Family $84.99|FAQ on same page says Family $7.50/month; K16 says $39.96 and $84.96|K14|
|22 Platforms|yes|Windows 11+, macOS, Linux (deb/rpm distros), iOS 17+, Android 9+, ChromeOS; Chrome, Safari, Firefox, Edge, Opera, Brave|K15|

### Apple Passwords
| Feature | Answer | Note | Source URL |
|---|---|---|---|
|1 Save/update prompts|partial|Suggests and saves passwords; update prompt unconfirmed|A1|
|2 Autofill on load vs click|tap (inferred)|You tap the suggestion; Mac/Safari on-load behaviour unconfirmed|A2, A3|
|3 TOTP|yes|Setup by QR or key; fill by tap|A2|
|4 Card/address autofill|yes, via Safari|Contact steps confirmed; card steps are a separate article|A3|
|5 Item types|yes|Passwords, passkeys, verification codes, Sign in with Apple, Wi-Fi|A1|
|6 Files, expiry reminders|no (inferred)|Not among item types|A1|
|7 Link share with expiry|no (inferred)|Groups and AirDrop only|A5, A1|
|8 Emergency access|no|Legacy Contact excludes passwords, passkeys, payment data|A6|
|9 Shared vaults|yes|Shared groups; iOS 17/macOS 14+|A5|
|10 Password health|yes|Weak and reused alerts|A1|
|11 Breach monitoring|partial|Known leaks for saved passwords; no identity monitoring described|A1|
|12 Email aliases|yes, paid|Hide My Email, iCloud+ from $0.99/month|A7|
|13 Password history|yes|Per account, clearable|A4|
|14 Travel mode|unconfirmed|None found|A1|
|15 Native desktop autofill|unconfirmed for Mac apps|A1 confirms Mac autofill and third-party browser extensions only|A1|
|16 OS passkey provider|iOS/macOS yes; Android no (inferred); Windows unconfirmed|Windows setup page does not mention passkeys|A1, A13|
|17 Developer/agent tools|unconfirmed|No CLI, secrets manager, SSH agent or MCP found|A1|
|18 Watch/wearable|partial|Watch unlocks Mac and approves admin prompts; not autofill-specific|A8|
|19 Audits, bounty, paper|yes / partial|Bounty; Platform Security guide; certifications section exists, contents not read|A9, A11, A14|
|20 Encryption|partial|E2E; AES-256-GCM locally; sync KDF unconfirmed; no post-quantum statement for Keychain|A10, A11, A12|
|21 Price/year|free (inferred)|Built in; no price listed|A1|
|22 Platforms|partial|iOS/iPadOS 18+, macOS 15+, visionOS 2+; Windows via Chrome, Edge, Firefox; Linux/Android not listed|A1, A13|

### Still unconfirmed
- **Dashlane:** save prompts, autofill trigger, emergency access, aliases, travel mode, file limits and reminders, browser list, Linux detail.
- **Keeper:** aliases, desktop OS passkey provider, ID expiry reminders.
- **Apple:** update prompt, Mac native-app autofill, Windows passkeys, travel mode, developer tools, sync KDF.

Confidence: medium. The two PDFs (Dashlane white paper, Apple iOS 26 feature list) could not be read as text.


## Cloudflare connect without pasting a token (checked 29 December 2026)

Read by a researcher; the two marked rows I checked myself.

| Claim | Source | Status |
|---|---|---|
| Cloudflare offers self-serve OAuth clients to third-party apps, announced 3 June 2026 | https://developers.cloudflare.com/changelog/post/2026-06-03-public-oauth-clients/ | Researcher opened the page |
| Clients start private; going public is permanent and needs a name, logo, URL, scopes and a DNS record proving the domain | https://developers.cloudflare.com/fundamentals/oauth/create-an-oauth-client/ | Researcher opened it; I opened it and saw the PKCE, public-client and domain-verification sections |
| Browser apps use authorization code with PKCE and no secret | Same page | Researcher |
| The Cloudflare API cannot be called from a page on another site | Preflight to `https://api.cloudflare.com/client/v4/accounts` returned HTTP 400 with no CORS headers | Run by me |
| The token endpoint allows listed origins per client | `allowed_cors_origins` in the create-client API; a preflight from an unlisted origin returned 204 with no allow header | Inferred; not tested with a registered client |
| The "Deploy to Cloudflare" button needs no server but gives the app nothing back, and does not support Pages | https://developers.cloudflare.com/workers/platform/deploy-buttons/ | Researcher |
| Token template links only pre-fill a form; the user still copies the token | https://developers.cloudflare.com/fundamentals/api/how-to/account-owned-token-template/ | Researcher |

Not established: the exact permission names the connect flow must ask for, and whether every call that setup makes accepts an OAuth permission. One run on a scratch account settles both.

## Vault screen layouts, for the mockups

Opened on 29 December 2026 to compare how other managers lay out the vault screen. The comparison is in `ward-mockups.html` under "The vault screen, compared".

| Product | Source | What was read |
|---|---|---|
| 1Password, Mac app | https://support.1password.com/getting-started-mac/ and its overview picture | Sidebar rows, the "All Categories" menu, search across the top, three columns |
| Bitwarden, desktop app | https://bitwarden.com/help/getting-started-desktop/ and its first picture (dated 9 November 2026) | Sidebar rows, the "Type" filter, the table and its columns. The third column for an open item is from the help text, not the picture |
| NordPass, web vault | Two screenshots Adrian supplied | Sidebar rows, type tabs with "More", the table, the panel for an open item |
