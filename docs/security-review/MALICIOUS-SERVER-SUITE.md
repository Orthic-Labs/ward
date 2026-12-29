# The malicious-server suite

Plan step P2.4. RightKit crate `rightkit-vault-hostile-server` (unpublished), branch `lane/l10-assurance`. The client is the real `SyncClient` and vault; the server and the file tamperer are written by the suite.

```
cargo test -p rightkit-vault-hostile-server
cargo test -p rightkit-vault-hostile-server -- --ignored
```

On 29 December 2026, on Linux, on top of `lane/l2-format` at `114427439` (file format 3): 47 tests pass, 1 is ignored, and it fails when run. L2 raised its crate versions there, so the other lanes' version requirements had to be raised temporarily for Cargo to resolve. **It has not run in Gate. Format 3 is not in any published version Ward pins**, so findings S5 and S6 still apply to what Ward ships ([WHAT-SHIPS.md](WHAT-SHIPS.md)).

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
| Changed KDF settings or salt, on password, device-key, recovery-code and recovery-passkey unlock; KDF memory below 64 MiB; unknown suite or older format | Does not open |
| Another vault's root key or integrity value, or none; a secret moved between items; a deleted item restored from an old copy, manifest included; an item removed; a revision time changed | Does not open |
| The revoked device's old root key, after rotation | Opens nothing written since |
| A foreign, altered or stale recovery wrap, or a wrong recovery secret | Does not open |
| Recent operations or a revocation withheld while a checkpoint covering them is served | `Rollback` on the next pass, also after a restart |
| Another suite id on a key wrap or a device entry | The wrap is not accepted; the device list is refused |
| A planted sign-in device, or a member relabelled as one | Refused |
| A whole made-up device list handed to a new browser | The browser does not enrol into it |
| A `rotate` request whose new key, salt or costs are replaced on the way | The signature covers all of them |
| A vault header that is older (at a device that has taken one), altered, or signed by a non-member or revoked device | Not taken |
| A hostile challenge (KDF out of bounds, bad salt, not JSON) or an answer that is no session | Refused before the password is used |
| A challenge carrying another origin or account | Ignored: the proof names the client's own |
| A master password change without the current one | Refused; the change replaces the Worker proof key |
| A challenge with KDF settings below the floor | No keys are derived |
| A proof made with the wrong password, salt or account; a proof replayed for another account, origin, action, nonce or expiry | Does not verify |

The C1 derivation and C2 transcript are also checked against `ward-v3.json` by a second implementation written from the contract text.

## Not refused today

| Attack | Why | Closes with |
|---|---|---|
| An older, genuinely signed header offered to a device that has taken none yet, such as a newly joined one: it goes back to the previous password | With no record there is no version to compare against | Lane L2: for example, give a new device the current header version when it joins or signs in |

## Accepted limit

The whole vault file replaced by an older copy of itself opens; the format says so (`vault/integrity.rs`). The sync checkpoints are what detect it.

## Not covered

- **The Worker's side of contract C2** (one use of a challenge, its lifetime, throttling, rotation, never returning the key): that is the server, L3's to test.
- **The proof over HTTP:** not written. L3's `/v2/auth` routes are on `lane/l3-server` (`8c1ad637e`), but merged with format 3 the server does not compile (three errors against the new device keys), it still answers `prove` with `{token, expires_in}` where contracts 1.1 fix `{session, expires_at}`, and its check of the longer `rotate` signature has not been run against the client.
- **Hybrid X25519 with ML-KEM-768 itself:** the suite checks that another suite id is refused. The primitives are checked by L2's published-vector tests, not here.
- **Attachments** and the HTTP adapter's parsing of hostile responses.
