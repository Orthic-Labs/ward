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

## Line numbers

Find code by symbol name. The line numbers in the earlier work pack are wrong.
