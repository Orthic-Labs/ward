# Ward: final architecture

Locked 29 December 2026 on Adrian's nine rulings. This file wins over every other document in this folder and over the handover where they differ. Changing a ruling needs Adrian's word.

Nothing here is built yet. The steps that build it are in [03-IMPLEMENTATION-PLAN.md](03-IMPLEMENTATION-PLAN.md); the lane orders are in [05-WORK-ORDERS.md](05-WORK-ORDERS.md).

## The shape in one paragraph

A user signs in to a Ward account on ward.orthiclabs.com (level 1), which finds their vault. The vault is sealed data in the user's own Cloudflare account. Their master password (level 2) opens it on the device, in Rust. Orthic holds a login and the vault's address and can open nothing. Desktop and phone apps keep a local copy and plug into the operating system's own password and passkey prompts. The browser extension is part of the desktop app. Agents can use a secret but never see it. Servers run an unattended daemon with one scoped token per program.

## Locked rulings

### R1. One-click Cloudflare setup and the level-1 account

- No user ever creates or pastes a Cloudflare token.
- "Connect Cloudflare" is a same-tab redirect to Cloudflare's own consent page and back. No pop-up.
- Cloudflare's API refuses calls from a web page on another site, so a stateless forwarder on ward.orthiclabs.com makes the provisioning calls. It keeps nothing. The Cloudflare permission is revoked as soon as setup ends.
- The level-1 account lives on ward.orthiclabs.com: Google, Apple, or email with optional authenticator code.
- It stores only `{account_id, login_identity, sync_worker_url}`. No vault data, no keys, no master password.

### R2. Any-browser sign-in, no Secret Key

- The mandatory Secret Key leaves the key ladder before the format is frozen.
- **Level 1:** sign in to the Ward account. That resolves the user's Worker address and issues a short-lived access ticket. The user's Worker checks the ticket before it serves any sealed vault data.
- **Level 2:** the master password alone, through Argon2id at 64 MiB, with a strength floor at sign-up. Decryption happens on the device in Rust or WASM.
- A printable recovery code is issued at sign-up. It is for a forgotten master password only, and is never needed to sign in on a new browser.
- The same two levels apply on the web, the desktop and the phone.

### R3. Agents and phone approvals

- No agent is ever given a secret's value. The reveal tier is removed.
- Tier 1 stays: fill, a local proxy, pinned commands. Tier 2 stays: short-lived tokens.
- If desktop Ward is locked, the CLI and agents are locked too.
- No push service in version 1. The desktop's own passkey prompt covers "no QR code from the phone". If remote approval is added later, the phone app pulls pending requests from the user's Worker when opened, and a wake-up ping can sit on the Orthic Worker then.

### R4. Servers

- An unattended server daemon (`wardd`) is allowed.
- One server vault, with a scoped token per program: of 100 keys, program A's token reads only its ten, B's its ten, C's its ten.
- Secrets are delivered in memory. No `.env` file on disk.

### R5. Extension and the host bug

- The web app is the standalone way in from a browser.
- The extension pairs with the desktop app, fills, and shows items in its pop-up. It does not run without the app. Step P3.8 is dropped.
- Finding S1 (the host hands a password to any local program) is a bug and is fixed in P0.3.

### R6. Post-quantum wrapping and review

- Keys are wrapped with X25519 and ML-KEM-768 together, with a suite identifier in every wrap.
- Neither wave 2 nor launch waits on a paid outside firm. Review is Daybreak plus the automated malicious-server suite (P2.4). The documents state the audit status honestly. Adrian applies to open-source security programmes after launch.

### R7. Sharing

- One-item share links stay (P5.6). Emergency access is dropped (P5.7).

### R8. Priority and lane discipline

- The Legion lens audit is skipped for now; Adrian runs it later.
- The priority is Ward working end to end on real targets, so it can be published and contributors brought in.
- No two parallel lanes edit files in the same Rust crate at the same time.

### R9. Recovery is gated on the Cloudflare account

"Prove Cloudflare account" means a same-tab Cloudflare sign-in that shows the user owns the account the Worker runs in. It is the gate for every recovery flow.

- **Lost level-1 login or authenticator device:** proving the Cloudflare account lets the user bind a new login or authenticator at once. They then unlock with the master password as usual.
- **Forgotten master password:** the Cloudflare proof, plus one unwrap by a key the user holds:
  - Face ID, Touch ID or Hello on a device still enrolled; or
  - a recovery passkey (WebAuthn PRF); or
  - the printed recovery code, which is replaced with a fresh one after use.
- No root key that Cloudflare or Orthic could open is ever stored on either.

## What these rulings mean in practice

These follow from the rulings; they are stated so nobody is surprised later.

- **The master password is the only thing between a copied vault and its contents.** An authenticator code protects who is handed the sealed vault. It does nothing against someone who already has a copy and guesses offline. The strength floor in R2 is therefore part of the security design, not a nicety.
- **Orthic's service is trusted to gate access, not to keep secrets.** If it were broken into, the attacker could issue themselves tickets and fetch sealed vaults. They would still need each master password.
- **A user who forgets the master password and has no enrolled device, no recovery passkey and no recovery code has lost the vault.** Nobody can reset it. Sign-up says so in plain words.
- **Someone who takes over the user's Cloudflare account can rebind the level-1 login.** They already had the sealed vault at that point, and still need the master password.
- **No claim of FIPS validation** while XChaCha20-Poly1305 and Argon2id are in use.

## Raised with Adrian, not locked

### Open 1. What the email sign-in route stores

R1 says the account stores only three fields. Email sign-in cannot work on those alone: it needs something to check the user against, and the authenticator option needs its seed.

- **Recommended:** for the email route only, also store a password verifier (Argon2id) and the authenticator seed. Reset a forgotten account password through the Cloudflare proof in R9, so Orthic never has to send email and needs no mail provider.
- **Alternative:** sign in by a code sent to the email address. Nothing extra is stored, but Orthic then runs or pays for mail delivery.
- Google and Apple sign-in need neither.

### Open 2. Where lanes build

Adrian's working model: each lane in its own cloud container or worktree, on scratch copies of RightKit, building and testing locally, then opening pull requests, with no dependence on RightKit publishing while iterating.

- **Works today:** cloud containers. A lane builds Ward against its own RightKit checkout and publishes nothing.
- **Refused today:** on the Mac and the Dell, Gate builds only in the repository's own folder (rule OD-21) and refuses a clone or worktree. Lanes that need macOS or Windows (desktop packaging, Apple, Windows passkeys) cannot build in a Linux container.
- **Recommended:** Adrian lifts OD-21 for lane worktrees for the length of this build, and the Gate owner makes the change. Until then those three lanes write in worktrees and take turns building in the main folder.
