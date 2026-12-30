# Ward: contracts between lanes (version 1)

Frozen by the lead on 29 December 2026 so ten lanes can code at once without waiting on each other. They follow the locked rulings in [00-ARCHITECTURE.md](00-ARCHITECTURE.md). Nothing here has been compiled or run. If a contract is wrong or cannot be built, tell the lead with the evidence; the lead changes this file and tells the lanes that depend on it. Do not change a contract on your own branch.

`lp(x)` means a 4-byte big-endian length followed by the bytes of `x`.

## C1. Keys from the master password (owner L2; used by L1, L3, L4, L5, L7)

- Normalise the password to Unicode NFC before anything else.
- Strength floor, checked before Argon2id: 12 to 1,024 characters, not blank, not a repeated pattern of 1 to 4 characters, and either an estimate of 56 bits or more, or 20 or more characters with 10 or more different ones. L2 owns the estimator and its tests.
- `stretched = Argon2id v19 (password_nfc, salt16, KdfParams)`. Memory is never below 64 MiB.
- `prk = HKDF-SHA-256(salt = salt16, ikm = stretched)`. There is no Secret Key.
- Vault opening key: `expand("rightkit-password-vault/3 vault-opening-key\0" || lp(account))`, 32 bytes. It never leaves the device.
- Worker proof seed: `expand("rightkit-password-vault/3 worker-auth-ed25519-seed\0" || lp(account))`, 32 bytes, used as an Ed25519 seed. The public half is the Worker proof key.
- Test vectors: L2 writes them from its own passing tests to `crates/rightkit-password-vault/tests/vectors/ward-v3.json` and L1 and L3 test against that file. The vectors in the earlier work pack use different labels and are void.

## C2. Worker proof (owner L3 for the Worker, L2 for the client)

Transcript the client signs with the Worker proof key:

```text
lp("WARD-WORKER-AUTH-V1") || lp(account_id) || lp(worker_origin) || lp(action) || lp(nonce16) || expires_at_unix_u64_be
```

- `POST /v2/auth/challenge` with an access ticket (C3) or an enrolled device session returns only `{salt, kdf, nonce, expires_at}`. A challenge lives 60 seconds and is used once.
- `POST /v2/auth/prove` with `{nonce, signature}` returns a short-lived session. Sealed data needs that session.
- `POST /v2/auth/rotate` replaces the proof key. It needs a proof with the old key (password change) or a recovery ticket (C4).
- The Worker never returns the proof key, on any route.
- Failed proofs are throttled per account and per IP: 5 failures in 60 seconds, then `429` with `Retry-After`, doubling.
- An enrolled device may use its device key in place of the proof, as today.

## C3. Access ticket (owner L3)

- Issued by the account service after level-1 sign-in. Signed with the account service's Ed25519 key. The user's Worker gets the matching public key when it is set up and checks tickets offline.
- Signed bytes: `lp("WARD-ACCESS-TICKET-V1") || lp(account_id) || lp(worker_origin) || lp(ticket_id16) || expires_at_unix_u64_be`. Sent as base64url of those bytes followed by the 64-byte signature.
- Lives at most 10 minutes. The Worker refuses a ticket for another origin or account, and a ticket id it has already seen.
- A ticket alone gets a challenge and nothing else.

## C4. Account service (owner L3; client L1)

Base: `https://ward.orthiclabs.com/api/account/v1`. It stores only `{account_id, login_identity, sync_worker_url}`, plus for the email route a check value and an optional TOTP seed. It never sees the master password or anything sealed.

| Route | Body | Returns |
|---|---|---|
| `POST /signup/email` | `{email, account_pw_verifier, totp_seed?}` | `{account_id}` |
| `POST /login/email` | `{email, account_pw_verifier, totp_code?}` | `{account_id, sync_worker_url?, access_ticket, ticket_expires_at}` |
| `POST /login/oauth` | provider result (Google, Apple; Cloudflare only once proven on a scratch account) | same as above |
| `POST /cf/provision` | `{access_ticket, oauth_code, code_verifier, redirect_uri, worker_bundle_hashes, owner_claim, worker_auth_pk}` | `{sync_worker_url}` |
| `POST /recover/cf-prove` | `{oauth_code, code_verifier, redirect_uri}` | `{recovery_ticket}` (10 minutes) |

- `account_pw_verifier` is made in the browser, in Rust: `Argon2id (m = 19 MiB, t = 2, p = 1)` over the NFC account password, with salt = first 16 bytes of `SHA-256("ward.orthiclabs.com/l1-account-password/v1\0" || lp(lowercased email))`. Rust refuses an account password equal to the master password. The service hashes the verifier again before storing it.
- `/cf/provision` exchanges the code, runs the setup from `rightkit-cloudflare-setup`, registers `worker_auth_pk` and the ticket public key on the Worker, revokes the Cloudflare permission, and only then returns.
- Cloudflare connect is same-tab OAuth with PKCE. The PKCE state is sealed by Rust and held across the redirect. No pop-up, no token pasting.
- Scopes asked for: `account-settings.read, memberships.read, workers-scripts.read, workers-scripts.write, d1.read, d1.write, workers-r2.read, workers-r2.write`. No `offline_access`. Not yet proven against a real account: the scope names, the revoke call, and Cloudflare as a sign-in.

## C5. Format (owner L2)

- File format 3 carries a suite id. `0x0001` is Argon2id, HKDF-SHA-256, XChaCha20-Poly1305, Ed25519. The hybrid X25519 with ML-KEM-768 suite gets its own id; L2 picks the crate and records why. An unknown suite id fails closed.
- The KDF settings, salt and suite id are bound to the wrapped root key. A vault-wide integrity value sealed under the root key is checked on every unlock path, including biometric and passkey unlock.
- Revision flags (parents, updated time, tombstone, purge time) are inside the seal.
- Changing the master password needs the current one and replaces the Worker proof key (C2 rotate).
- Revoking a device rotates the root key. Today's root rotation takes a new master password, which revocation does not have, so L2 adds a rotation that does not.
- The format is frozen at P2.5. Until then L2 may change it and must tell L1, L3, L4, L5, L7 and L9.

## C6. Engine seams (owner L4; used by L8 and L9)

L4 lands these three first, as stubs that refuse, so L8 and L9 can code against them:

1. Grant methods routed to the agent hook: `vault.grant.request, .list, .show, .revoke, .proxy, .token, .run, .fill, .log`. `vault.reveal` stays unreachable from any grant.
2. A config switch for a system SSH agent socket, owner-only, routed through the agent hook.
3. An alias host beside the health host: `vault.alias.providers`, `vault.alias.create`.

## C7. Browser host (owner L4)

- Every call from the extension is signed with a key paired once with the desktop app, with a rising counter. A password fill also needs a single-use token minted by a click in the popup, 15 seconds, bound to the page and the item.
- A parent-process check is extra, never the only gate, and ships on a platform only after a test there proves the browser is the parent. On Windows Chrome is believed to start hosts through `cmd.exe`; treat that as unproven either way.
- `ward-engine --stdio` refuses to serve without a one-use launch secret from its parent.

## Version 1.1: rulings on problems the lanes found

These settle the contract problems reported by L1, L2 and L4 after their first pass. Where a ruling says a module "is the reference", the other side matches that code, and the owner keeps its doc comment current.

**C1**
- `account` is the level-1 `account_id`, on every platform. The account service issues it at sign-up, before the vault exists, and the vault is created with it as its ID. A desktop or phone that creates a vault signs up first.
- Formats 1 and 2 are refused and not migrated. No vault of those formats has shipped to a user.

**C2**
- Bytes on the wire are lower-case hex. The action names are `prove` and `rotate`. L2's `worker_auth.rs` in `rightkit-vault-sync` is the reference for request and answer bodies.
- The challenge returns `salt` and `kdf`, so the Worker must hold them: `/cf/provision` receives `public_key`, `salt` and `kdf` and stores them with the proof key.
- Rotate signs more than prove. Its transcript is the C2 transcript with action `rotate`, followed by `lp(new_public_key32) || lp(new_salt16) || memory_kib_u32_be || iterations_u32_be || lanes_u32_be`. The Worker refuses a rotate whose signature does not cover the key and settings it is asked to store. L2 changes the client; L3 the Worker.
- Two Worker routes were missing, both behind a proved session: one serves the vault header and the signed device list, one lets a new browser enrol itself. L2's `account_device.rs` is the reference for their bodies; L3 serves them under `/v2/`.

**C4**
- The verifier is 32 bytes, sent as lower-case hex. One Rust module computes it for every client: the account service crate exposes it behind a `client` feature, and the web (through WASM) and the desktop both call that. No second implementation.
- A new route binds another login or authenticator to an account: `POST /login/bind`. It needs a current level-1 session, or the Cloudflare proof from `/recover/cf-prove`.

**C5**
- The web store keeps the whole sealed vault file. A format 3 vault does not open from a header plus revision rows.
- The recovery code has the form `RPR1-` followed by letters and digits. Screens show that form.
- The workload share wrap moves to the same hybrid scheme as the other wraps (L8).

**C7**
- `hello` and `pair` cannot be signed, because no key exists yet. Every other call is signed.
- Open: the launch secret proves only that the caller knows 32 bytes it chose itself. The engine must also establish that its parent is a signed Ward program. How is decided on the Mac and the Dell at integration, with a test on each; until then S14 stays open.

## Version 1.2: a recovery ticket alone opens nothing

L3 reported that a forged recovery ticket could read the vault header and replace the proof key. That breaks two locked rulings: a break-in at Orthic's service cannot fetch a sealed vault, and R9 needs the Cloudflare proof **and** one held key. This replaces the recovery-ticket parts of C2 and of the 1.1 route table.

1. A recovery ticket alone gets the `recovery_wraps` and a fresh 16-byte nonce with its expiry. It gets no header, roster, key wraps or record. A recovery wrap opens only with the printed code or the recovery passkey.
2. The client opens a wrap, which gives the root key, and derives the sign-in device from it (`sign_in_device_keys`).
3. It signs with that device's Ed25519 key: the C2 transcript with action `recover`. It sends `POST /v2/auth/recover` with body `{nonce, signature}` behind the recovery ticket; a signature never travels in a URL. The Worker answers the same state as `GET /v2/auth/header`, plus a second `{nonce, expires_at}` for the rotate. No device id is sent: the Worker tries each active roster key except recovery devices. The Worker checks the signature against the active sign-in device in the roster it holds.
4. Rotate during recovery needs the ticket and a signature by the same key over the 1.1 rotate transcript, with a second fresh nonce. The Worker refuses a rotate that carries only a ticket.

5. The older `/v2/recovery/*` routes follow the same rule, or are removed if no client uses them.

An enrolled device that recovers with its biometrics signs with its own device key in steps 3 and 4. L2 owns the client and the bodies in `account_device.rs` and `worker_auth.rs`; L3 owns the Worker; L10 adds the attack.

## Version 1.3: separate level-1 session token from vault-Worker access ticket

L3 noted that sending the same `access_ticket` to the user's sync Worker (`POST /v2/auth/challenge`) and accepting it at `POST /login/bind` lets a compromised sync Worker replay the ticket against `ward.orthiclabs.com` to replace the level-1 login (since the sync Worker verifies tickets offline without marking Orthic's `v2_auth_once` table). This closes that hazard and fulfills C4 v1.1 ("current level-1 session"):

1. `POST /login/email` and `POST /login/oauth` issue a `level1_session` ticket signed under domain `WARD-LEVEL1-SESSION-V1` with `worker_origin = "https://ward.orthiclabs.com"` (max lifetime 10 minutes), in addition to `access_ticket` (domain `WARD-ACCESS-TICKET-V1`, `worker_origin = sync_worker_url` when provisioned, or `""` before provisioning).
2. `POST /login/bind` and `POST /cf/provision` accept **only** `level1_session` (or `recovery_ticket` on `/login/bind`), verifying domain `WARD-LEVEL1-SESSION-V1` and `worker_origin == "https://ward.orthiclabs.com"`, and spending its `ticket_id` once in Orthic's store. They refuse `WARD-ACCESS-TICKET-V1` tickets.
3. Clients never send `level1_session` to a user's sync Worker, and the sync Worker refuses `WARD-LEVEL1-SESSION-V1` tickets.
4. `POST /signup/email` and `rightkit-account-client::sign_up_request` accept optional `totp_seed` alongside `email` and `account_pw_verifier`.

## Version 1.4: separate recovery session from Worker recovery ticket, and self-contained `/recover/cf-prove`

Applies the Version 1.3 domain-separation pattern to Cloudflare recovery and removes the need to rebind level-1 login before recovering a forgotten master password:

1. `POST /recover/cf-prove` returns two single-use, 10-minute tickets with separate signing domains, plus the account coordinates needed for password recovery without an intermediate rebind:
   - `account_id`: the proven Ward account id.
   - `recovery_session` (domain `WARD-RECOVERY-SESSION-V1`, `worker_origin = "https://ward.orthiclabs.com"`, `session_expires_at`): accepted **only** at `POST /login/bind` (with `expected_origin = "https://ward.orthiclabs.com"`). The sync Worker refuses it. Clients never send it to a Worker.
   - When the account has a provisioned sync Worker (`sync_worker_url` present): also returns `sync_worker_url`, `recovery_ticket` (domain `WARD-RECOVERY-TICKET-V1`, `worker_origin = sync_worker_url`), `access_ticket` (domain `WARD-ACCESS-TICKET-V1`, `worker_origin = sync_worker_url`), and `ticket_expires_at`. `recovery_ticket` is accepted **only** by that Worker (`/v2/auth/header`, `/v2/auth/recover`, `/v2/auth/rotate`); `POST /login/bind` refuses it.
   - When the account has no sync Worker yet: issues `account_id`, `recovery_session`, and `session_expires_at` only (no `recovery_ticket`, no `access_ticket`, no `sync_worker_url`).
   - `POST /recover/cf-prove` never returns `level1_session`.
2. Invariant (Version 1.2 preserved): the full output of `POST /recover/cf-prove` alone opens zero sealed vault data (`GET /v2/auth/header` behind `recovery_ticket` returns only `recovery_wraps`, `nonce`, and `expires_at`; no `header`, `roster`, `wraps`, or `record`). Opening the vault still requires a held recovery secret (`RPR1-` code or recovery passkey PRF).
3. All clients (web, iPhone, Android) send `recovery_session` only to `POST /login/bind` and `recovery_ticket` only to the account's sync Worker.

## Line numbers

Find code by symbol name. The line numbers in the earlier work pack are wrong.
