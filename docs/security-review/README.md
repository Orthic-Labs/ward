# RightPass security review pack

Status on 2026-12-22: a pack for an outside cryptography specialist, prepared from source by reading only. No independent
review has happened, and nothing here certifies the product. Nothing was built, compiled, tested, installed or run to produce
these files. Each statement cites source, and a reviewer must confirm it against a pinned commit.

## Contents

| File | For | What it holds |
|---|---|---|
| `CRYPTO-REVIEW-PACK.md` | The specialist | Keys, formats, constructions, existing vectors and tests (each with file and line), and questions to examine |
| `THREAT-MODEL.md` | Everyone | Assets, adversaries, the mitigation the source names and what it does not stop; known gaps from the plan; open questions |
| `DEPENDENCY-LICENCES.md` | The owner and the gate | Licence tally of the 674 `[[package]]` entries in `Cargo.lock` from cached manifests (661 registry entries tallied; 12 local workspace crates and 1 git entry are not in the tally), the entries that need a decision, and what was not run |

Runbooks for the same review are in `../runbooks/`:

* `../runbooks/RESTORE-DRILL.md`: restore and drill of a sealed backup, with synthetic data.
* `../runbooks/ROLLBACK.md`: what each kind of rollback does, from source, and the blocked steps.

The workload broker document is `../WORKLOAD_BROKER.md`. On 2026-12-22 its code pointers and exit-code claims were corrected to
match source (the broker's library is in `rightkit-vault-workload`; exit codes 2 and 3 are the process exits in
`crates/workload-broker/src/main.rs`; the status strings are the answers to agent calls). In this second pass the wrap-key line
was corrected to `broker/mod.rs:816`, the window method list was completed (nine methods, not six), and the request expiry
(600 seconds, `RK/rightkit-vault-agent/src/agent.rs:155`) was added.

## Engine methods used

None. This pack is documentation only. It adds no call to `src/lib/engine.ts`.

## Open items that need the owner

1. An independent cryptography specialist has not been engaged (RP-D12 in the plan). This pack is the input for that engagement.
2. No disclosure policy or contact exists in this repository. There is no `SECURITY.md`.
3. No signing-key compromise and user-notification runbook exists. Only the two runbooks above are drafted.
4. The licence record disagrees with the source. `docs/READINESS.md` lines 70 and 79 say GPL-3.0. The RightKit vault crates
   declare `MIT OR Apache-2.0`. The owner must choose the record (the plan lists this as the licence choice).
5. The `r-efi` and `fiat-crypto` entries and the eight UniFFI and five other MPL-2.0 crates need the owner's decision or a gate check
   (see `DEPENDENCY-LICENCES.md`, section 4).
6. The attachment AAD, the Argon2 KDF parameter source and the password rule need the specialist's view
   (`CRYPTO-REVIEW-PACK.md`, section 5).
7. `APP/Cargo.lock` does not yet carry the RightKit versions the app's manifests pin, and the web wasm pin (`=0.1.3`) differs from
   the tree (`0.1.6`). The integration owner regenerates the lock through `gate`; `DEPENDENCY-LICENCES.md`, section 7 has the table.
8. The RightKit packages added in this round (split-key vault, sealed export, passkeys, provider, native host, SSH, health, import,
   agent and connectors) are listed in `CRYPTO-REVIEW-PACK.md`, section 7, with citations. None is reviewed beyond those lines.
   `rightkit-vault-provider` is untracked in the RightKit tree and no app manifest names it yet.
9. RightKit source conflicts for the RightKit owner (not edited here): `RK/rightkit-vault-sync/src/driver/backup.rs:9` says the
   drill "writes nothing", but `driver/backup.rs:386-389` writes the record file; `rightkit-vault-native-host`'s description says a
   four-method surface, but `protocol.rs:372-405` handles six methods.
10. Two items in the first round's open list are closed by source: the 10-minute request expiry exists (`RK/rightkit-vault-agent/src/agent.rs:155`),
    and seed and attachment reveal is refused in the engine in the tree read (`THREAT-MODEL.md`, section 2a). Plan statements that this
    pass could not confirm, and one it contradicts (signer identity), are in `THREAT-MODEL.md`, section 3.

## Not run

* `gate` licence check (`cargo deny`), the test suites, and any build on the Mac or the Dell.
* Fixed known-answer vectors for the AEAD, Argon2id and HKDF constructions. None were found in source; the specialist must supply them.
