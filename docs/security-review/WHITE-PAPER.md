# Ward security white paper

29 December 2026. **No independent review has been done. The storage and key formats are not frozen. Do not keep the only copy of anything in Ward yet.**

This paper says what Ward is meant to protect, how, and against whom. Each part is marked **Built** (in the versions the branch pins, listed in [WHAT-SHIPS.md](WHAT-SHIPS.md); source read, and not necessarily run) or **Designed** (locked in [the architecture](../plans/2026-12-29-audit/00-ARCHITECTURE.md) and [the contracts](../plans/2026-12-29-audit/06-CONTRACTS.md), not yet in shipped code). Detail: [CRYPTO-REVIEW-PACK.md](CRYPTO-REVIEW-PACK.md), [THREAT-MODEL.md](THREAT-MODEL.md).

## 1. The parties

| Party | Holds | Trusted for |
|---|---|---|
| The owner's devices | The keys, the decrypted vault while unlocked | Everything |
| The owner's Worker, in the owner's Cloudflare account | Sealed data and protocol metadata | Availability only |
| Orthic | The web page's code, the app and update downloads; designed: a login and the Worker's address | Serving honest code. Nothing it stores opens a vault; a compromised live service could serve altered web code or misuse a permission during setup |
| Agents and programs on a device | No vault keys. A pinned command receives the secret it was approved for | Nothing. Those running as the same OS user are not isolated from each other (P6.1, open) |

## 2. Keys

**Built (format 2).** The vault opens with the master password and a 256-bit Secret Key kept on the device and in a printed kit. Argon2id (recommended: 64 MiB, 3 passes) stretches the password; HKDF-SHA-256, salted with the Secret Key, gives the key that unwraps the account root key. Collections and item revisions each have their own key. Everything is sealed with XChaCha20-Poly1305. Each device has an Ed25519 signing key and an X25519 key.

**Designed (format 3).** The Secret Key is removed, so any browser can open the vault with the account sign-in and the master password. Argon2id's output is split by HKDF into the vault-opening key, which never leaves the device, and an Ed25519 proof key whose public half the Worker holds. The master password then alone protects a copied vault: a strength floor is enforced, memory is never below 64 MiB, and wraps use X25519 together with ML-KEM-768.

## 3. Sync against a server that lies

**Built.** The client treats the server as hostile. The device list is append-only, hash-chained and signed. Every operation is signed and ciphertext only. Devices sign checkpoints of what they have seen, and refuse a log that is shorter (rollback) or different (fork). A collection key is accepted only when signed by an active device. A tombstone needs a signature like any other write. The server saying a device is revoked wipes nothing unless the signed list says so.

The [malicious-server suite](MALICIOUS-SERVER-SUITE.md) plays these attacks against the real client. It also records what is **not** refused today:

- In what Ward ships today, a server can keep a device from seeing recent operations, or a recent revocation, even while handing it another device's checkpoint that covers them; the device notices once it writes into the gap. A development branch refuses this on the next pass.
- A device with no memory and no checkpoint cannot tell a consistent old copy from the present.
- A server can always refuse to answer.

**Designed.** The Worker serves sealed data only to a valid access ticket *and* a proof signed with the password-derived key or an enrolled device's key, throttles failures and never returns the public half. A ticket alone gets the salt and a challenge.

## 4. The vault file

**Built.** Item content is sealed and bound to its vault, collection, item and revision. **Open:** the KDF settings are not authenticated, and there is no integrity value over the whole vault, so someone who can write the file can remove an item, restore a deleted one or change revision times (audit S5, S6). Format 3, on a development branch and in no published version, closes them, and the suite's tests for them pass there.

## 5. On the device

**Built, with open findings.** Locking drops keys. Biometric unlock releases a copy of the root key held by the operating system. While the vault is unlocked, another program running as the same user can obtain a saved password through the browser host (S1, reproduced), and the engine accepts owner commands on its standard input from whatever starts it (S14). Malware running as the user on an unlocked device is outside what Ward can contain; these two findings make it easier than it should be, and are planned fixes.

**Designed.** Agents use secrets and never receive them. Servers get one token per program. Every host call from the extension is signed with a paired key, and a password fill needs a single-use token from a click.

## 6. The web vault

Every visit downloads the code from Orthic's host. A compromised host, DNS or certificate could serve code that reads the vault after it is unlocked, and no check inside that page can prevent it. The installed apps do not have this exposure in the same way. The build records a SHA-256 of every file, and the whole web build reproduces byte for byte (see [BUILD-PROVENANCE.md](BUILD-PROVENANCE.md)).

## 7. Recovery

**Built.** A recovery code derives a separate device that can re-enrol. **Designed:** every recovery is gated on proving the Cloudflare account, and a forgotten master password also needs a key the owner holds (an enrolled device's biometric, a recovery passkey or the printed code). Nobody else can reset it.

## 8. What Ward does not claim

No FIPS validation. Signatures are not post-quantum. Nothing protects a secret from the program or site it is given to, from a compromised operating system, or from its owner being tricked into typing it elsewhere.
