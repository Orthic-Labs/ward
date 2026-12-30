# Ward: final architecture

Locked 29 December 2026 on Adrian's nine rulings, with three follow-up rulings the same day (R1 email route, R2 Worker proof, R8 where lanes build). This file wins over every other document in this folder and over the handover where they differ. Changing a ruling needs Adrian's word.

Nothing here is built yet. The steps that build it are in [03-IMPLEMENTATION-PLAN.md](03-IMPLEMENTATION-PLAN.md); the lane orders are in [05-WORK-ORDERS.md](05-WORK-ORDERS.md).

## The shape in one paragraph

A user signs in to a Ward account on ward.orthiclabs.com (level 1), which finds their vault. The vault is sealed data in the user's own Cloudflare account. Their master password (level 2) opens it on the device, in Rust. Orthic holds a login and the vault's address and can open nothing. Desktop and phone apps keep a local copy and plug into the operating system's own password and passkey prompts. The browser extension is part of the desktop app. Agents can use a secret but never see it. Servers run an unattended daemon with one scoped token per program.

## Locked rulings

### R1. One-click Cloudflare setup and the level-1 account

- No user ever creates or pastes a Cloudflare token.
- "Connect Cloudflare" is a same-tab redirect to Cloudflare's own consent page and back. No pop-up.
- Cloudflare's API refuses calls from a web page on another site, so a stateless forwarder on ward.orthiclabs.com makes the provisioning calls. It keeps nothing. The Cloudflare permission is revoked as soon as setup ends.
- The level-1 account lives on ward.orthiclabs.com: Google, Apple, Cloudflare, or email with an account password and an optional authenticator code.
- It stores only `{account_id, login_identity, sync_worker_url}`. No vault data, no keys, no master password.
- **Email route only:** it also stores a check value for the account password and the authenticator seed. The browser hashes the account password in Rust before sending it, so Orthic never receives the password itself. Sign-up refuses an account password that is the same as the master password. A forgotten account password is reset by proving the Cloudflare account (R9), so Orthic sends no email.
- "Continue with Cloudflare" depends on Cloudflare's sign-in giving an identity to a third party. That is not yet tested.

### R2. Any-browser sign-in, no Secret Key

- The mandatory Secret Key leaves the key ladder before the format is frozen.
- **Level 1:** sign in to the Ward account. That resolves the user's Worker address and issues a short-lived access ticket.
- **The ticket alone fetches only the key-derivation salt and a challenge.** The master password, through Argon2id, is split by HKDF-SHA-256 into two independent keys: the key that opens the vault, which never leaves the device, and a signing key (Ed25519) whose public half is registered on the user's Worker. The Worker serves sealed vault data only when it has both a valid ticket (or an enrolled device's session) and a valid signature over its challenge from that signing key (or from an enrolled device's key).
- The Worker never hands out the registered public half, and it limits failed attempts. Otherwise the public half would let an attacker test guesses offline.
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
- **Where lanes build:** Gate's one-folder rule (OD-21) stays and Gate is not changed. Cloud lanes build in their containers. The Windows lane is alone on the Dell and builds in `D:\claude\ward`. Mac lanes write in worktrees and take turns building through Gate in `/Volumes/D/claude/ward`. The three uncommitted files in `qa-e2e/go` are committed by their owner before anything is packaged; nothing is stashed.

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

- **The master password is the only thing between a copied vault and its contents.** The account sign-in and the Worker proof decide who is handed the sealed vault. They do nothing against someone who already has a copy and guesses offline. The strength floor in R2 is therefore part of the security design, not a nicety.
- **Nothing stored at Orthic opens or contains a vault, but a break-in at the running service is not harmless.** The stored records hold sign-in data and vault addresses. An attacker who controls the live service could do more: serve altered web-app code, misuse the short-lived Cloudflare permission a user grants during setup, or send a new browser to an address of their own and guess the master password offline from the answer. Recovery asks for read-only permission, so that permission cannot change or read a vault. Devices already enrolled do not depend on the service to open a vault. (Corrected 30 December after an independent review; the earlier text said a break-in could not fetch a sealed vault.)
- **A break-in at the user's own Cloudflare account can.** It yields the sealed vault and the registered public half, and guessing is then offline. The master password is the defence there.
- **A user who forgets the master password and has no enrolled device, no recovery passkey and no recovery code has lost the vault.** Nobody can reset it. Sign-up says so in plain words.
- **Someone who takes over the user's Cloudflare account can rebind the level-1 login.** They already had the sealed vault at that point, and still need the master password.
- **No claim of FIPS validation** while XChaCha20-Poly1305 and Argon2id are in use.

## Nothing is open

Both points raised on 29 December were ruled the same day and are folded into R1 and R8 above. Two things remain untested, not undecided: that every call Cloudflare setup needs is allowed under the connect permission, and that Cloudflare's sign-in can serve as a level-1 login.
