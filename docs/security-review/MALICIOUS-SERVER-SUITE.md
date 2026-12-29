# The malicious-server suite

Plan step P2.4. RightKit crate `rightkit-vault-hostile-server` (unpublished), branch `lane/l10-assurance`. The client is the real `SyncClient` and vault; the server and the file tamperer are written by the suite.

```
cargo test -p rightkit-vault-hostile-server
cargo test -p rightkit-vault-hostile-server -- --ignored
```

On 29 December 2026, on Linux: 22 tests pass, 7 are ignored, and all 7 fail when run. **It has not run in Gate.**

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
| Lowered KDF settings with a password unlock; settings below the file minimum; unknown format; substituted root key; a secret moved between items | Does not open |

## Not refused today

| Attack | Why | Closes with |
|---|---|---|
| Recent operations withheld while a newer checkpoint is served | The checkpoint is deferred on every pass and never becomes an error | Lane L2 (new finding) |
| A revocation withheld while a newer checkpoint names it | Same | Lane L2 (new finding) |
| Lowered KDF settings on a device unlock | That path never reads them (S5) | P0.5 |
| KDF memory below 64 MiB | The file minimum is 19 MiB (contract C1) | P2.0 |
| Deleted item restored from an old copy; item removed; revision time changed | No vault-wide integrity value (S6) | P0.5 |

A possible fix for the first two, for L2 to judge: a checkpoint still ahead of the log after a further full read is a rollback. One honest race (another device pushing between the two reads) must stay allowed.

## Not covered

- **The Worker proof (contract C2)** and a **wrong proof key**: neither the client nor the Worker code exists yet. Add them when L2's and L3's branches do: a challenge with KDF settings below the floor; a signature made for another account, origin, action or nonce; a proof key the Worker substitutes.
- **Format 3 and suite ids (C5)**: written against format 2. L2's change of the vault API will need `tests/vault_file.rs` updated, and the `#[ignore]` lines removed as each closes.
- **Root key rotation on revocation (S8)**: not a server attack; it belongs in the vault and engine tests.
- **Attachments** and the HTTP adapter's parsing of hostile responses.
