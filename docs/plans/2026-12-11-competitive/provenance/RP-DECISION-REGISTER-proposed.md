# RP decision register (proposed)

Status: **PROPOSED, awaiting owner ratification.** Nothing here is an approved ruling yet. The 14 items
below were preselected in a message, which is a UI state, not approval.

Audited against `main` at `f158ea6`. Sources: `docs/pack-v2/06_Decisions_and_Risks.md`,
`docs/READINESS.md`, and the code in this repository.

---

## 1. Locked decisions (carry forward)

| Decision | Locked position | Where it lives |
| --- | --- | --- |
| Architecture | RightKit owns reusable logic; RightPass composes it | `docs/READINESS.md`, "Owner decisions" |
| Licence | GPL-3.0 for RightPass, with boundaries for shared RightKit crates | `docs/READINESS.md` |
| Scope | Personal use first; multi-user key hierarchy from day one | `D1` |
| Sign-in | Independent service sign-in; optional Google never unlocks the vault | `D3`, `docs/READINESS.md` |
| Agent security | No raw secret reads, generic HTTP or process execution through agent surfaces | `D9` |
| Credential ownership | Personal credentials stay on owner-controlled devices | `D10` |
| Branding | Celadon, standard RightKit shell | `docs/READINESS.md` |
| Build vs fork | Own Rust implementation, absorbing OSS designs/components | `D13` |

These are not reopened by any RP-D item.

---

## 2. The 14 RP decisions

Verdicts: **Agree**, **Agree with amendment**, **Needs evidence**.

### RP-D01 Platform coverage

Owner recommendation: Windows, macOS, Linux, iOS and Android, including full mobile vault apps.

**Verdict: Agree with amendment.** Lock all five in scope. Sequence them: Windows/macOS desktop and the
existing providers first, then full mobile apps, then Linux. Linux needs its own work for Secret Service,
the extension, native fill and packaging; it should not block the owner's own migration. "All five OS"
overlaps RP-D04 (mobile apps), so one work package should own mobile app completion, not two.

### RP-D02 Sync and self-hosting

Owner recommendation: Cloudflare by default; self-hostable; keep D1 if it passes tests; local-only mode.

**Verdict: Agree with amendment.** Keep one wire protocol and storage adapters. D1 is acceptable only if it
proves single-writer ordering, atomic cursors, operation dedup, per-account isolation, rollback detection
and restore. Where ordering cannot be proven, Durable Object remains the safer default (`D8`). Do not
rebuild an existing backend without evidence. A standalone SQLite/Docker server is a new work package, not
a small adapter. Local-only already works (the vault is local).

*Not verified here:* the server is not in this repository; I cannot confirm D1 is the implemented backend.

### RP-D03 Post-quantum readiness

Owner recommendation: keep the current suite; evaluate hybrid X25519 + ML-KEM-768 for enrollment and
recipient transfer before freezing the wire protocol.

**Verdict: Agree.** The suite stays versioned and the decision belongs to the independent crypto reviewer
(`D7`). Hybrid KEM protects key-transfer messages recorded today; it does not change the vault at rest.
Do not change primitives before `G0-02`.

### RP-D04 Complete consumer feature scope

Owner recommendation: full parity: cards, identities, addresses, passkeys, TOTP, API credentials, SSH
keys, bank accounts, licences, documents, Wi-Fi, notes, custom fields, attachments, history, trash,
archives, tags, favourites, multi-account, health, breach checks, generators, portability.

**Verdict: Agree as canon, with amendment.** This is a multi-milestone scope, not one milestone. The item
model is currently a generic field bag with seven kinds (`login`, `passkey`, `api_credential`, `ssh_key`,
`card`, `note`, `identity`); typed templates for address, bank account, Wi-Fi, licence and document do not
exist yet. Attachments have no protocol. Import/export is absent. Sequence: import, TOTP, trash/favourites/
history, attachments, then the additional kinds.

### RP-D05 Sharing and emergency access

Owner recommendation: full sharing, links, family, emergency contacts, team permissions; implement after
personal-vault qualification.

**Verdict: Agree.** Requires recipient key wrapping, invitations, revocation, server support and audit.
The key hierarchy is designed for it (`D1`); nothing is built. Staging it after personal use is correct.

### RP-D06 Human developer functionality

Owner recommendation: secret references, CLI reads, env/template injection, SSH agent, Git signing, key
generation, shell integrations, SDK, separate from agent permissions.

**Verdict: Agree with amendment.** The current `rp` deliberately has no reveal, save, delete or unlock
(`crates/cli/src/main.rs`). Human-authorized reads need their own authentication/approval path, distinct
from agent grants. SSH signing already exists; Git signing, secret references and injection do not.

### RP-D07 Agent and workload credentials

Owner recommendation: one credential authority, four lanes (owner, local agent, remote agent, workload),
isolated browser execution, typed connectors, OAuth/OIDC, grants, revocation, receipts, optional dynamic
credentials.

**Verdict: Agree with amendment.** The four lanes are partly built (owner, local agent, workload; remote
approvals are partial). "Credential authority for the Orthic ecosystem" is a suite-level scope change and
needs its own contract. `D10` stays locked: no personal key leaves owner devices. OAuth token management,
OIDC federation and dynamic credentials are new work.

### RP-D08 Email aliases

Owner recommendation: pluggable alias-provider interface (SimpleLogin, Addy.io, Fastmail); integrate into
registration; first-party aliases later.

**Verdict: Agree.** No first-party email infrastructure now. Needs a privacy review of provider calls and
of what is stored in the vault.

### RP-D09 Travel mode, duress, hardware security

Owner recommendation: include travel mode and hardware-key unlock; defer destructive duress.

**Verdict: Agree with amendment.** The device-unlock backend exists (`vault.unlock_device`, feature
`protected-unlock`; the crate documents Windows as the less-protected mode), but the desktop UI does not
wire it. Do not ship biometric-only unlock as equivalent if `G0-03` cannot prove an OS-gated key unwrap
(`D11`). Travel mode removes vaults from devices: it needs a recoverable design and an explicit warning.
Duress stays deferred until a threat model exists.

### RP-D10 Open-source absorption

Owner recommendation: selective reuse; GPL-compatible ports allowed; AGPL reference-only; record commit,
licence, dependencies, maintenance and functionality.

**Verdict: Agree.** GPL code may enter RightPass (GPL-3.0). It must not enter MIT/Apache RightKit crates
unless that crate is explicitly GPL-designated with a policy entry. The adoption ledger (`G0-01`) stays
mandatory.

### RP-D11 Web vault and browser strategy

Owner recommendation: full web vault and Chrome, Edge, Brave, Firefox, Safari extension; share crypto and
matching with native clients; no second TypeScript engine.

**Verdict: Agree.** The web vault already uses the Rust core through WASM, so the "no second engine" rule
holds. Missing: web deployment hardening (`W3-09`), Safari/Firefox packaging, and extension parity
(OTP, cards, identities, passkeys, inline menu).

### RP-D12 Migration and release authority

Owner recommendation: keep the staged real-secret policy.

**Verdict: Agree.** This is `D15`. Independent crypto review and a restore drill remain prerequisites.

### RP-D13 Bundle identifier

Owner recommendation: `com.orthiclabs.rightpass`.

**Verdict: Agree.** Already used: `src-tauri/tauri.conf.json`, Android `applicationId`, and the key-store
namespace `com.orthiclabs.rightpass.vault`.

### RP-D14 Agent assignment

Owner recommendation: Gemini 4 Neon primary implementer; SubQ Savant cross-repository reviewer and
secondary implementer; GPT final architectural/acceptance reviewer.

**Verdict: Intent accepted; execution not possible in this harness.** This session offers generic
subagents (`default`, `coder`, `explore`, `plan`, `researcher`, `supervisor`, `writer`), not Gemini 4 Neon
or SubQ Savant by name. I cannot dispatch those models here. The capability scores in the proposal are not
measured benchmarks and are not evidence. What I can honor: one primary implementer, one independent
cross-repository reviewer, one acceptance reviewer, and deterministic gate authority over all of them.
Giving the import/health package to the secondary implementer as a trial is reasonable.

---

## 3. Factual corrections

| Claim | Check at `f158ea6` |
| --- | --- |
| "Web PRF disabled" | Accurate in effect: PRF is implemented but gated off by `PRF_UNLOCK_WIRED = false` (`web/src/enroll/types.ts`). The lifecycle needs completion and qualification. |
| "Biometric UI: wire existing protected-key implementation" | Backend exists (`vault.unlock_device`, `rightkit-password-vault` `device.rs`); the desktop UI does not call it. |
| "Empty signing identities" | True: `MAC_TEAM_ID` and `WINDOWS_SIGNER_COMMON_NAME` are `""` in `crates/engine/src/owner.rs`; the broker fails closed until filled. |
| "Import and health: reuse existing RightKit implementations" | Not verified. No import or health crate appears in this repository's `Cargo.lock`. Check RightKit before planning reuse. |
| "Existing D1 architecture" | Not verified here; the sync server is in RightKit, not this repository. |
| Bundle ID | Already `com.orthiclabs.rightpass` in the Tauri config and Android app. |

---

## 4. Ratification checklist

- [ ] RP-D01 Platform coverage, with sequencing
- [ ] RP-D02 Sync backend: D1 only with proven ordering; self-host later
- [ ] RP-D03 PQ readiness, suite decision to the crypto reviewer
- [ ] RP-D04 Full consumer scope, multi-milestone
- [ ] RP-D05 Sharing and emergency access, staged
- [ ] RP-D06 Human developer tooling, separate from agents
- [ ] RP-D07 Four lanes and suite credential authority
- [ ] RP-D08 Pluggable alias providers
- [ ] RP-D09 Travel mode and hardware unlock; duress deferred
- [ ] RP-D10 Selective GPL-compatible absorption
- [ ] RP-D11 Web vault and cross-browser extension
- [ ] RP-D12 Staged migration
- [ ] RP-D13 Bundle identifier
- [ ] RP-D14 Agent roles (intent only in this harness)
