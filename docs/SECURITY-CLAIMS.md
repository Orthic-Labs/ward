# What Ward claims, exactly

29 December 2026. This page is about Ward as it is today. It is checked against the source of the versions in [WHAT-SHIPS.md](security-review/WHAT-SHIPS.md); "checked" means read, not proven by test unless it says so.

**Ward is pre-release. It has had no independent security review. Its storage format will change.**

## The website today

`ward.orthiclabs.com` serves a vault that stays in your browser. It is built to connect only to itself, so it does not sync and sends your vault nowhere. Your browser can delete that storage; keep a copy of anything that matters. The page's code comes from Orthic on every visit: if that host were taken over, the code it served could read your vault after you unlock it.

## What a sync server sees

Sync runs on a server in your own Cloudflare account (the apps and the next web release). It stores your items sealed. It, and anyone who gets into that account, **can see**:

- account and device identifiers, device public keys, and when devices were added or removed;
- how many changes there are, when they were made, and the size of each sealed item and attachment;
- pairing and recovery records, including a recovery verifier and, if recovery is set up, the sealed vault header with its key-derivation settings and salt;
- network addresses (in Ward's own throttle records only as a shortened hash; Cloudflare's logs are under your account).

It **cannot read** titles, addresses, user names, passwords, notes, cards, one-time-code seeds, passkey keys, attachment names or contents, or collection names.

It can withhold or delete your data. The apps detect a server that rewinds or rewrites history they have seen. They do **not** yet detect every way of hiding recent changes ([details](security-review/MALICIOUS-SERVER-SUITE.md)).

## What Orthic receives

No vault contents, master password, Secret Key or vault key. The desktop app asks `api.orthiclabs.com` for updates. Its licence client is switched off, so it makes no licence call, and its crash records are written to a folder on your computer, not uploaded. The planned Ward account will store a login and your server's address, and for email sign-in a password check value and an optional authenticator seed; it is not built yet. During one-click Cloudflare setup, also not yet live, your temporary Cloudflare permission will pass through Orthic's server. Nothing Orthic stores can open a vault. A compromised live service could still serve altered web code, or misuse that permission during setup.

## Programs and agents running as you

These describe the branch in development. None of it is released.

- The desktop engine checks the signature of the program that started a helper. This raises the bar. It is **not** a boundary against another program running as you, and Linux has no such check. What protects your items is the unlock and its Touch ID or Windows Hello prompt. The finding (S14) stays open.
- For the browser, the boundary is the pairing you approve, not that signature check. The browser extension has a lock of its own: it can stay open and fill while the app window is locked. It locks with its own Lock button, when the browser closes, and when the computer locks or sleeps, unless you turn on "Keep unlocked".
- Agents running as the same operating system user are **not** isolated from each other: one can use another's grants. A separate operating system user is the real separation, and it is not built yet (plan step P6.1).
- Ward does not print or return a secret to an agent unless you allow output. A pinned command still receives the secret in its environment, so an agent with a shell as the same user can read it.

## Other connections

A breached-password check exists and runs only when you ask for it; it sends the first five characters of a password's SHA-1 hash to the breach service, not the password.

## Post-quantum

| Part | Today |
|---|---|
| Item and file encryption (XChaCha20-Poly1305, 256-bit) and Argon2id | Symmetric; not broken by known quantum algorithms at these sizes |
| Sharing keys between your devices (X25519) | **Not post-quantum.** Someone who records it now could open it with a future quantum computer |
| Signatures (Ed25519) | **Not post-quantum** |
| Planned before the format is frozen | X25519 together with ML-KEM-768 for key sharing. Signatures stay Ed25519 |

## Audits

None by an outside party. An internal read of the source on 29 December 2026 found problems, several still open; its formal verdict was "unknown, not a pass". It also found that another program running as you could ask the browser helper for a password. The helper now answers only a browser, every request must be signed by an extension you paired, and a fill needs a fresh click; this is tested in the packages, and the test against the built helper has not been run yet. One that matters to you now:

- Someone who can change your local vault file can remove or restore items without Ward noticing.

A review by Daybreak is planned before the format is frozen. Its report will be published.

## What Ward never claims

That it can protect a secret after it has been typed into a site or given to a program; that it can protect an unlocked, compromised computer; that anyone can reset a forgotten master password; FIPS validation.

## Reporting a problem

See [SECURITY.md](../SECURITY.md). Ward is open source under Apache-2.0.
