# The malicious-server suite

Plan step P2.4. RightKit crate `rightkit-vault-hostile-server` (unpublished), branch `lane/l10-assurance`. The client is the real `SyncClient` and vault; the server and the file tamperer are written by the suite.

```
cargo test -p rightkit-vault-hostile-server
cargo test -p rightkit-vault-hostile-server -- --ignored
```

On 29 December 2026, on Linux, on top of `lane/l2-format` at `1239e580a` (file format 3): 31 tests pass, 2 are ignored, and both fail when run. **It has not run in Gate. Format 3 is not in any published version Ward pins**, so findings S5 and S6 still apply to what Ward ships ([WHAT-SHIPS.md](WHAT-SHIPS.md)).

## Refused today

| Attack | What the client does |
|---|---|
| The log is cut short, or an older copy of the whole server is restored (also after an app restart) | `Rollback` |
| A second history at the same position | `Fork` |
| An item removed from the log, at a device that had seen it | `Rollback` |
| An item removed from before an enrolment, at the new device | `Fork` |
| An item removed, once the deceived device writes into the gap | `Fork` |
| An old write repeated after a delete | Counted as a duplicate; the item stays deleted |
| A tombstone signed by the server, in a device's name with a bad signature, or by a revoked device | Refused; the item stays |
| A write turned into a delete | Refused |
| A revoked device's enrolment replayed, old or renumbered | Not accepted |
| Keys swapped in the device list, or during pairing | Refused |
| A changed key wrap | Refused |
| "You are revoked" with no signed revocation | `ServerContradictsRoster`; nothing is dropped |
| Changed KDF settings or salt, on password and on device-key unlock; KDF memory below 64 MiB; unknown suite or older format | Does not open |
| Another vault's root key or integrity value, or none; a secret moved between items; a deleted item restored from an old copy, manifest included; an item removed; a revision time changed | Does not open |
| The revoked device's old root key, after rotation | Opens nothing written since |
| A master password change without the current one | Refused; the change replaces the Worker proof key |
| A challenge with KDF settings below the floor | No keys are derived |
| A proof made with the wrong password, salt or account; a proof replayed for another account, origin, action, nonce or expiry | Does not verify |

The C1 derivation and C2 transcript are also checked against `ward-v3.json` by a second implementation written from the contract text.

## Not refused today

| Attack | Why | Closes with |
|---|---|---|
| Recent operations withheld while a newer checkpoint is served | The checkpoint is deferred on every pass and never becomes an error | Lane L2 |
| A revocation withheld while a newer checkpoint names it | Same | Lane L2 |

A possible fix, for L2 to judge: a checkpoint still ahead of the log after a further full read is a rollback. One honest race (another device pushing between the two reads) must stay allowed.

## Accepted limit

The whole vault file replaced by an older copy of itself opens; the format says so (`vault/integrity.rs`). The sync checkpoints are what detect it.

## Not covered

- **The Worker's side of contract C2** (one use of a challenge, its lifetime, throttling, rotation, never returning the key): that is the server, L3's to test.
- **The challenge over HTTP:** no client crate calls `/v2/auth/challenge` or `/v2/auth/prove` yet. When one does, test it against this hostile server: it must send the proof only to its configured origin and take nothing from the answer on trust.
- **Hybrid X25519 with ML-KEM-768 (C5, P2.2):** not in `lane/l2-format`.
- **Attachments** and the HTTP adapter's parsing of hostile responses.
