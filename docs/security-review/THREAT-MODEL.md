# RightPass threat model

Status: a draft written from source on 2026-12-22, by reading only. It has not been reviewed by anyone outside the project.
No independent review has happened. Each mitigation below cites the code that is said to provide it. A reviewer must
confirm each citation and each stated limit. Roots and line conventions are as in `CRYPTO-REVIEW-PACK.md` (including its
bare-file-name rule). The RightKit tree was read with uncommitted changes; pin a commit before relying on a line.

## 1. What is protected

| Asset | Where it sits | Source |
|---|---|---|
| Passwords, notes, cards, TOTP seeds, custom fields in item bodies | Vault file, sealed per revision | `RK/rightkit-password-vault/src/vault.rs:2097-2110` |
| Secret Key (the device half of the unlock) | OS credential store; Emergency Kit on paper | `RK/rightkit-password-vault/src/engine.rs:117-140`; `keys.rs:115-117` |
| Account root key and collection keys | Wrapped in the vault file; unwrapped only while unlocked | `vault.rs:497-541, 905-912` |
| Attachments (up to 50 MiB each) | Sealed files in the attachment folder; key inside the item | `attachment.rs:32-42, 240-281` |
| Device-unlock root key | Blob sealed by Secure Enclave or Windows Hello, in `<vault>.device` | `device.rs:34, 160-162, 287` |
| Shares given to an unattended machine | Sealed to that machine's key, inside a signed credential | `RK/rightkit-vault-workload/src/seal.rs:1-10`; `credential.rs:35-48` |
| Backups | `.rkbackup` files and sealed attachments in the owner's folder | `RK/rightkit-vault-sync/src/driver/backup.rs:12-13` |
| Split-key secrets (own API keys) | Blob in the user's cloud app folder; data key wrapped under server key and client secret | `RK/rightkit-vault/src/blob.rs:9-16`; `lib.rs:1-12` (section 7 of the crypto pack) |
| Passkey private keys | P-256 scalar inside a passkey record | `RK/rightkit-passkeys/src/credential.rs:58, 275` |
| Sealed exports | `rightkit-vault-export/1` file, encrypted under a passphrase | `RK/rightkit-vault-import/src/export.rs:1-5, 211-284` (plaintext path at `export.rs:6-8`) |

## 2. Adversaries and what stops them

| Adversary | Attack | What stops it (as the source says) | What does not stop it |
|---|---|---|---|
| Thief or finder of a stolen disk | Reads the vault file | The file holds only envelopes; the root key needs the password and the Secret Key (`keys.rs:371-400`; `vault.rs:905-912`). The Secret Key is not in the file (`keys.rs:115-116`). | A weak password with the Secret Key also stolen (the Emergency Kit). The file's KDF cost is read from the file (see the crypto pack, section 5). |
| Someone at an unlocked device | Uses an open session | Not established in this pass: the lock and idle-timeout behaviour was not traced. | Anything the OS shows while unlocked. |
| Device-unlock thief | Uses Touch ID or Windows Hello on the device | Blob is opened only by the OS-bound key; changing the biometric set invalidates it (`device.rs:5-11, 72-75, 280-290`). The password still unlocks. | A user who enrols a finger they do not control. |
| Sync server operator | Reads or edits stored data | Item bodies and collection keys are sealed; wraps are signed by an active device and checked against the roster (`RK/rightkit-vault-sync/src/keydist.rs:4-8, 221-272`). Devices pin checkpoints and refuse rollback or fork (`checkpoint.rs:1-12`; `error.rs:66-69`). Requests go only to `https://host` (`http.rs:63, 183`). | Metadata the server sees: account id, device ids, roster, wrap timing and sizes, item counts (not verified in this pass). Withholding data. |
| Network attacker | Man in the middle | HTTPS only (`http.rs:45-63`). Session tokens come from a device signature over a server challenge with the origin named, challenge single use (`session.rs:1-20`). | Compromise of the TLS trust store on the device. |
| Recovery-code holder without a device | Signs in with the recovery code | The server keeps only a lookup id and a verifier (`recovery.rs:1-16`). The recovery device needs the code and the root key together (`recovery_device.rs:1-20`). | Anyone holding the code and the password and the Secret Key. A generated code carries 160 bits; the minimum allowed is 130 bits (`recovery.rs:7-8, 31`). |
| Revoked device | Reads new writes | Rotation demands a new collection epoch, and writes wait for it (`keydist.rs:9-18`). | Keys and plaintext the device already copied. The doc says the credentials inside must be rotated at their services (`keydist.rs:9-18`, the last paragraph). |
| Malicious or prompt-injected agent | Reads a shared credential | Agents have no read method; `vault.agent.call` runs the connector inside the broker (`RK/rightkit-vault-workload/src/broker/mod.rs:14, 691`). Agent calls are gated by grants (`docs/WORKLOAD_BROKER.md`). | An allowed action can still do what the connector does, within the grant's budget. |
| Passkey or password request from a page or app | Gets a credential for another origin | A page is believed only through the exact origin and explicit aliases (`RK/rightkit-vault-provider/src/lib.rs:8-9`). A privileged origin is trusted only with a client data hash, and a hash only with a privileged origin (`caller.rs:15-18`). The passkey core checks origin and relying party again (`caller.rs:25`). | The platform's report of the caller's package and signing certificate (not reviewed). |
| Other browser extension or local process | Asks the native host for a fill | The host admits only callers on the allowlist in the host manifests; an empty or malformed manifest admits nobody (`RK/rightkit-vault-native-host/src/identity.rs:8-11, 161-198`). The vault's gate is the engine (`lib.rs:10-13`). | The command line that names the extension is an assertion by whoever starts the process, not a credential (`lib.rs:10-13`). Another process that can start the host is not stopped by this check. |
| Breach-check provider | Learns which passwords the user has | Only the first 5 hex characters of the SHA-1 reach a checker; the rest is compared locally (`RK/rightkit-vault-health/src/breach.rs:1, 14`). The check is opt-in; the engine can pass a disabled checker (`breach.rs:27`). | The 5-character prefix itself is sent when the check runs. |
| Holder of a sealed export file | Opens the export | Encrypted under an Argon2id key from the passphrase, with a passphrase of at least 12 characters (`RK/rightkit-vault-import/src/export.rs:31, 189-200, 211-284`). | A weak passphrase. Plaintext CSV is a separate path that needs an explicit acknowledgement (`export.rs:6-8`). |
| Compromised unattended machine | Uses its shares or tries to keep a revoked credential | It holds only its shares and its own keys. Credentials last at most 90 days (`credential.rs:35`). Revocation lists carry a rising sequence number (`docs/WORKLOAD_BROKER.md`, "Publish a list first"). The grace period defaults to one hour and at most 24 hours (`credential.rs:37-39`). | Whatever the shares unlock while the credential is valid. A machine clock set back (`credential.rs:41` allows 300 seconds of skew). |
| A host that withholds a newer revocation list | Keeps an old list | Bounded by `offline_grace_secs` or by expiry (`docs/WORKLOAD_BROKER.md`). | Revocation cannot reach a broker that is offline for longer than the grace period. |
| Same-user malware or an administrator | Reads memory or files | Out of scope (`docs/WORKLOAD_BROKER.md` threat table, citing `docs/pack-v2/04_Agent_Access.md` section 16). | Everything the user process can read. |
| Someone with a copy of an old backup | Restores an older state | Restore goes only into an empty slot, after the backup opens in memory with its password and Secret Key (`RK/rightkit-vault-sync/src/driver/recovery.rs:849-900`). The restored device starts with sync off, so older items are not reported to other devices as deleted (`driver/recovery.rs` doc, `leave_sync`). | The restored vault is an older state. Items changed after the backup are not in it. |

## 2a. Current state of seed and attachment reveal (changed in the tree read)

In the uncommitted RightKit tree read on 2026-12-22, `vault.reveal` and `vault.version.reveal` refuse TOTP and HOTP seeds
and `attachment.*` secrets with the code `not_revealable` (`RK/rightkit-password-vault/src/engine.rs:617-630`; the call at
`engine.rs:1119-1128` and `engine/records.rs:212-215`). An earlier reading of this model, that the engine returns any field,
is superseded for this tree. The check is in the engine, not only in the app's UI. The pinned commit must show the same.

## 3. Known gaps stated by the project, with the status found on 2026-12-22

These come from the completion plan's "Where it stands" table (`docs/plans/2026-12-22-completion/PLAN.md`). This pass
checked each against source as stated below. A row marked "not confirmed" is a claim this pass could not find in source; it
is not a finding that the gap is closed.

* The engine admits only programs signed by the macOS team or the Windows Authenticode signer in `crates/engine/src/owner.rs`. An unsigned build of the CLI, MCP server or browser host is refused. There is no signer identity for Linux.
  **Conflicts with source:** `APP/crates/engine/src/owner.rs:23-27` builds a broker policy with two signers (the macOS team and the
  Windows Authenticode signer). Whether a shipped build admits the CLI, MCP and browser host is not verified here.
* Web recovery answers "not available in this build" (plan; `rightkit-vault-wasm/src/wasm.rs`; P22, P30).
  **Not confirmed:** the string is not in `RK/rightkit-vault-wasm/src`. The app's web code has a similar message for passkey
  unlock (`APP/web/src/enroll/copy.ts:62`).
* The web vault can delete a revision that is still waiting to sync (plan; `rightkit-vault-wasm/src/session.rs`; P30).
  **Not confirmed:** `RK/rightkit-vault-wasm/src/session.rs:1120-1131` says a queued row is deleted only when its revision is no
  longer a head, and that a caller writes the returned delta in one transaction. The claimed defect was not reproduced by reading.
* A dry run of a sealed import enables the ordinary Import button for a file nobody previewed (plan; `src/views/MigrationView.tsx`; P03).
  **Not confirmed:** `APP/src/views/MigrationView.tsx:78-79` says the button is enabled only for a preview made from the current inputs.
* Agents cannot be paired from the app (plan; `src/views/AgentsView.tsx`; P37).
  **Status changed:** `APP/src/views/PairAgent.tsx` and `OwnerRequests.tsx` now exist in the app. Whether `AgentsView` renders them
  end to end was not traced.

## 4. Out of scope for this model

* Hardware of the owner's devices, firmware, and the operating system's key store.
* The correctness of third-party crates beyond their licences (see `DEPENDENCY-LICENCES.md`).
* Denial of service by a hostile server beyond the size limits named in the code (`vault.rs:71-82`; `attachment.rs:32-34`;
  `RK/rightkit-vault-native-host/src/frame.rs:7`).
* Side channels, timing and power, beyond the constant-time comparison in `keys.rs:286-293`.
* Legal process and the user's own disclosures.

## 5. Open questions for the owner

1. Who receives a vulnerability report? No disclosure contact or policy file exists in this repository (`APP` has no `SECURITY.md`).
2. What is the notification path for a signing-key compromise? No runbook exists in this repository. Only the restore and rollback runbooks in `docs/runbooks/` are drafted.
3. The threat model assumes the workload machine's user is trusted. Is that the intended boundary for shared credentials?
4. Split-key blob: who operates the entitlement service that releases the server key, what it may log, and how a lapsed or deleted
   account is handled (`rightkit-vault/src/lib.rs:4-6`; the crate's README, not read in this pass).
5. Native host: the crate description says a "four-method surface", but `protocol.rs:372-405` handles six methods (`hello`,
   `status`, `matches`, `lockdown`, `fill`, `capture`). The owner or the RightKit owner must reconcile the two.
