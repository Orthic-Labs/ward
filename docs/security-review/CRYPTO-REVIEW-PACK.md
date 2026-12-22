# RightPass cryptography review pack

Status: prepared on 2026-12-22 by reading source only. Nothing was built, compiled, run or tested for this pack.
No independent review has happened. This pack states what the source shows, with file and line. It does not say the
constructions are sound, and nothing here is a certification. Second pass (same day): every citation below was checked
against source; corrections are listed in section 8.

## Roots and conventions

* `RK` = `/Volumes/D/scratch/rightpass-20261222/wt/wave2b/crates/`. Paths written `rightkit-*/src/...` are under `RK`.
  It was read before it was committed. The packages were published from RightKit commit `707dee49b` (paths under `crates/`),
  with later fixes to sync, recovery and the idle lock, so line numbers can be off. Review that commit, not these numbers.
* `APP` = `/Volumes/D/scratch/rightpass-20261222/wt/app/`. Paths written `crates/...`, `docs/...` or `src/...` are under `APP`.
* Bare file names are resolved by crate, because several crates share names (`keys.rs`, `vault.rs`, `engine.rs`, `owner.rs`):
  * `keys.rs`, `vault.rs`, `secret.rs`, `device.rs`, `attachment.rs`, `engine.rs`, `hotp.rs`, `totp.rs`, `vault/rotation.rs`
    mean `RK/rightkit-password-vault/src/`.
  * `recovery.rs`, `recovery_device.rs`, `keydist.rs`, `identity.rs`, `enroll.rs`, `session.rs`, `checkpoint.rs`,
    `codec.rs`, `error.rs`, `http.rs`, `pairing.rs`, `driver/...` mean `RK/rightkit-vault-sync/src/`.
  * `seal.rs`, `signed.rs`, `package.rs`, `credential.rs`, `revocation.rs`, `owner.rs`, `text.rs`, `gate.rs`, `broker/...`
    mean `RK/rightkit-vault-workload/src/`.
  * `rightkit-vault/src/...` (the split-key crate, section 7) and `rightkit-passkeys/src/...` are written in full.
* "Enc" is the length-prefixed encoding in `RK/rightkit-vault-sync/src/codec.rs` (`Enc::new` at line 42): a domain
  string first, then each field as an 8-byte big-endian length and its bytes; a `u64` is 8 bytes big-endian. The workload
  crate has its own copy with the same layout (`RK/rightkit-vault-workload/src/text.rs:105-116`).
* Primitives in use: Argon2id (crate `argon2`), HKDF-SHA-256 (`hkdf`, `sha2`; the split-key crate uses `ring`),
  XChaCha20-Poly1305 (`chacha20poly1305`), XChaCha20-Poly1305 STREAM in BE32 mode (`chacha20poly1305` `stream` API,
  attachments), ChaCha20-Poly1305 (`ring`, split-key crate), Ed25519 (`ed25519-dalek`, strict verification), X25519
  (`x25519-dalek`), ECDSA P-256 (`p256`, passkeys and SSH), SHA-256, SHA-1 (breach-check prefix only, section 7), and
  HMAC-SHA1/256/512 for the one-time codes (`totp.rs:1-8`, `hotp.rs:1, 105`; RFC 4226 and RFC 6238).
  Randomness comes from `getrandom` (`secret.rs:77-78`) or from `random_array` in the sync crate (`codec.rs:75`).

## 1. Keys

| Key | Size and source | Where it lives | Wrapped or derived by | Source |
|---|---|---|---|---|
| Secret Key | 256 bits, random | OS credential store through `SecretKeyStore` / `OsKeyStore`; shown once as the Emergency Kit (`RK1-` plus 52 Crockford base-32 symbols); never in the vault file | Input to the Account Unlock Key | `keys.rs:115-117, 123-124, 128-151, 154-199`; `RK/rightkit-password-vault/src/engine.rs:117-140` |
| Password | UTF-8 text from the user, at least 8 characters | Not stored | Argon2id input (raw bytes; no Unicode normalisation found) | `vault.rs:2178-2185`; `keys.rs:390-391` |
| Salt | 16 bytes, random per vault; stored as hex in the vault file | Vault file field `salt` | Argon2id salt | `keys.rs:69, 364-368`; `vault.rs:219` |
| KDF parameters | `memory_kib`, `iterations`, `lanes`, read from the vault file | Vault file field `kdf` | Argon2id cost; validated by range only | `keys.rs:72-112` |
| Stretched password | 32 bytes, Argon2id v0x13 output | Memory only | HKDF input | `keys.rs:382-392` |
| Account Unlock Key (AUK) | 32 bytes | Never stored | HKDF-SHA-256 with salt = Secret Key bytes, IKM = stretched password, info = `"rightkit-password-vault/1 account-unlock-key\0"` followed by the account id | `keys.rs:393-399` |
| Account Root Key | 32 bytes, random (`RootKey`) | Vault file field `root_key`, wrapped by the AUK | Wraps collection keys and local records | `secret.rs:113`; `vault.rs:813-820` (create), `905-912` (unlock), `963-966` (password change) |
| Collection key (per epoch) | 32 bytes, random per epoch | `collections[].key` and `old_keys[]`, each wrapped by the root key | Wraps item keys | `vault.rs:141-157, 507-515, 528-541` |
| Collection name key | the collection's current epoch key | `collections[].name` | Seals the collection name | `vault.rs:517-525, 147-156` |
| Item key (per revision) | 32 bytes, random | `revisions[].key`, wrapped by the collection epoch key | Seals the item body | `vault.rs:2097-2110` |
| Local record key | the root key | `local-record` envelopes (agent and sealed local state) | Seals local records | `vault/rotation.rs:31-33, 116, 189` |
| Device unlock blob | root key, sealed by an OS-bound key (Secure Enclave P-256 or Windows Hello) | Separate file `<vault file>.device` | Opened after Touch ID or Windows Hello | `device.rs:34, 160-162, 287`; `keys.rs:34-54` |
| Attachment key | 32 bytes, random per attachment; 19-byte nonce prefix, random | Inside the item's secret field (`attachment.<id>`), so inside the sealed item body | Seals an attachment (STREAM, 64 KiB chunks) | `attachment.rs:38-42, 46-60, 240-281` (prefix length at `attachment.rs:41`) |
| Recovery code | `RPR1` plus 26 to 52 Crockford base-32 symbols (130 to 260 bits); a generated code has 32 symbols (160 bits) | Shown once; never stored by the sync crate | HKDF gives a lookup id and an Ed25519 seed | `RK/rightkit-vault-sync/src/recovery.rs:1-16, 25-31, 120-160` |
| Recovery lookup id | 32 bytes, hex (64 characters) | Server (lookup only) | HKDF-SHA-256, no salt, info `"rightpass-recovery/1 lookup\0" \|\| account` | `recovery.rs:9, 25, 102-108, 120-140` |
| Recovery verifier | Ed25519 public key of the recovery seed | Server | Ed25519 from HKDF seed (info `"rightpass-recovery/1 key\0" \|\| account`) | `recovery.rs:10, 26, 129, 133, 143-144` |
| Recovery device keys | Ed25519 and X25519 seeds | Roster entry of the account (a device) | HKDF-SHA-256 with no salt; IKM is the length-prefixed canonical code and the root key; info is Enc of domain and account | `recovery_device.rs:35-36, 75-100` |
| Device keys | Ed25519 signing seed and X25519 encryption seed, each 32 bytes random | Device storage (not reviewed here) | Device id = first 16 bytes of SHA-256 of Enc(`rightkit-vault-sync/device-id/1`, sign key, enc key) | `identity.rs:15-25, 48-70` (`DeviceId::derive` at `identity.rs:18-24`) |
| Key wrap (per recipient device) | 32 bytes (collection key), ephemeral X25519 per wrap | Sync server relays the wrap; the server cannot read it | HKDF-SHA-256 with salt = SHA-256(transcript), IKM = X25519 shared secret, info `"rightkit-vault-sync/wrap/1 key"`; XChaCha20-Poly1305 with AAD = salt | `keydist.rs:35-40, 179-185, 221-270` (salt at `keydist.rs:256, 307`) |
| Wrap signature | Ed25519 by the issuing device | Inside the wrap | Strict verify on receipt | `keydist.rs:36, 167-177, 270-272`; `identity.rs:112-116` |
| Enrollment bundle key | X25519 ephemeral to the new device's encryption key | Bundle | HKDF-SHA-256 with salt = transcript, info `"rightpass-web/enroll-bundle/1 key"` | `enroll.rs:1-30, 33-34, 89-93, 99-140` |
| Device session | Ed25519 signature over the session bytes | Sent to the server once per challenge | Challenge is single use; the signed bytes name the server's origin | `session.rs:1-21` |
| Checkpoint | Ed25519 by the device | Server stores it; devices pin the highest they saw | `rightkit-vault-sync/checkpoint/1` domain | `checkpoint.rs:1-16` (domain at `checkpoint.rs:15`) |
| Workload keys | Two 32-byte seeds (`sign_seed`, `enc_seed`) held as `Zeroizing`; `DeviceKeys` is rebuilt from them. Generated on the workload machine by `rp-broker enroll` from the OS random source; never derived from an owner key (`broker/enroll.rs:22, 59-60`) | Machine state directory, owner-only | Not derived from the owner's keys | `broker/state.rs:125-140`; `identity.rs:57-70` |
| Workload share key | Ephemeral X25519 per share, to the workload's encryption key | Share blob in the package | HKDF-SHA-256 with salt = SHA-256(AAD), info `"rightpass-workload/share/1 key"` | `seal.rs:1-10, 26-27, 48-51, 94-110` |
| Workload local derivations | Vault password and vault-wrap key, each 32 bytes | Not stored | HKDF-SHA-256, salt none, from the workload's encryption seed; info `"rightpass-workload/vault-password/1"` and `"rightpass-workload/vault-wrap/1"` | `seal.rs:129-135`; `broker/mod.rs:76-77` (constants), `:816` (wrap key), `:818` (password) |
| Workload vault Secret Key wrap | XChaCha20-Poly1305 under the wrap key, AAD `rightpass-workload/vault-secret-key/1` | File in the workload state directory | Load at `broker/mod.rs:169`; save at `:178` | `broker/mod.rs:78, 161-180`; `seal.rs:58-76` |
| Owner issuer keys for workload credentials | Ed25519 and X25519 `DeviceKeys` rebuilt from stored seeds for the issuer account `issuer-keys` (64 bytes stored, base64) | Owner's OS credential store, service `com.orthiclabs.rightpass.workload` (namespace from `APP/crates/protocol/src/lib.rs:58-65`) | Signs credentials and revocation lists | `owner.rs:73, 225-249` (store call at `owner.rs:229`); `signed.rs:17, 44, 55` |

## 2. Formats

| Format | String and layout | Source |
|---|---|---|
| Vault file, current | `rightkit-password-vault/2`; fields `format`, `account`, `kdf`, `salt`, `root_key`, `collections`, `items`, plus extra keys | `vault.rs:63, 215-226` |
| Vault file, format 1 (still read) | `rightkit-password-vault/1` (`keys::FORMAT`); migrated on open | `keys.rs:67`; `vault.rs:664` (`migrate`) |
| Envelope | `{ "n": hex nonce (24 bytes), "c": hex ciphertext with 16-byte tag }` | `keys.rs:222-227`, `keys.rs:313-354` |
| Envelope AAD (format 1 style) | Enc-like: each of `FORMAT`, account, purpose, collection, item as a 4-byte big-endian length and bytes, then the revision as 8 bytes big-endian | `keys.rs:230-236, 295-310` |
| Revision AAD (format 2) | Domain `rightkit-password-vault/2 revision`, then vault id, purpose, collection, item, random revision id (each length-prefixed), then the epoch as 8 bytes big-endian | `keys.rs:238-266` |
| Revision envelope export | `rightkit-password-vault/revision/1` | `vault.rs:65` |
| Detached collection | `rightkit-password-vault/detached-collection/1` | `vault/rotation.rs:9` |
| Device record | `rightkit-password-vault/device/1`; `{format, account, mechanism, blob}`; blob AAD purpose `device-root-key`, revision 1 | `device.rs:34-35, 137-140, 160-162`; `keys.rs:34-54` |
| Attachment | `rightkit-password-vault/attachment/1`; AAD = `FORMAT` NUL `id`; 64 KiB plaintext chunks, BE32 STREAM, 16-byte tags; 50 MiB limit and 20 attachments per item; SHA-256 of the sealed blob is kept with the record | `attachment.rs:32-42, 55, 226-232, 240-281, 297-330` |
| Backup file | `rkbackup-<account tag>-<unix seconds>.rkbackup` and `rkbackup-<account tag>-files/` | `driver/backup.rs:12-13, 33, 252, 262` |
| Backup record (drill) | The vault file path with its extension replaced by `rkpv.backup`; holds `last_at`, `tried_at`, `last_error`, `last_drill_at` | `driver/backup.rs:81-82, 126-134` |
| Recovery state | `<vault file>.recovery`; `{"format": "<app>-recovery-state/1", ...}` | `driver/recovery.rs:19, 22, 186` |
| Recovery code | `RPR1` plus 26 to 52 symbols, canonical form after removing spaces and hyphens | `recovery.rs:7-8, 25-31` |
| Key wrap | `rightkit-vault-sync/wrap/1` (domain), `rightkit-vault-sync/wrap-sig/1` (signature), `rightkit-vault-sync/key-id/1`, `rightkit-vault-sync/collection-meta/1` | `keydist.rs:35-38` |
| Device id | `rightkit-vault-sync/device-id/1` | `identity.rs:18-24` |
| Sync session | `rightkit-vault-sync/device-session/1` | `session.rs:21` |
| Enrollment transcript | `rightpass-web/enroll-transcript/1`; bundle plaintext = root key (32) \|\| recovery generation (u64, big-endian) \|\| header JSON | `enroll.rs:1-30, 33, 112` |
| Recovery device | `rightkit-vault-sync/recovery-device/1 sign` and `... enc` | `recovery_device.rs:35-36` |
| Workload share | `rightpass-workload/share/1`; AAD = Enc of domain, credential id, share id, workload device id | `seal.rs:26-27, 38-46` |
| Workload signed document | `rightpass-workload/signed/1`; `{format, body, issuer_sign_key, signature}`; `rightpass-workload-package/1`; `rightpass-workload-credential/1`; `rightpass-workload-revocations/1` | `signed.rs:17`; `package.rs:25`; `credential.rs:32`; `revocation.rs:21` |
| Workload key file | `rightpass-workload-key/1`; issuer `rightpass-workload-issuer/1` | `broker/state.rs:22-23` |
| Split-key blob (section 7) | `rightkit-vault` blob `VERSION = 1`; labels `rightkit-vault/1/wrap` and `rightkit-vault/1/data` | `rightkit-vault/src/blob.rs:29, 33-34` |
| Sealed export (section 7) | `rightkit-vault-export/1` | `RK/rightkit-vault-import/src/export.rs:27` |

## 3. Constructions, in one place

1. Unlock: `AUK = HKDF-SHA256(salt = SecretKey, ikm = Argon2id(password, salt, kdf), info = "rightkit-password-vault/1 account-unlock-key\0" || account)`; `root = Unwrap_AUK(root_key envelope, root_aad)` (`keys.rs:371-400`; `vault.rs:905-912`).
2. Collection key: `Wrap_root(collection key, Aad{purpose "collection-key", collection, revision = epoch})` (`vault.rs:507-515`).
3. Item revision: `Wrap_epochKey(item key, RevAad{purpose "item-key", ...})` and `Seal_itemKey(body, RevAad{purpose "item-body", ...})` (`vault.rs:2097-2110`).
4. Legacy revisions bind the revision counter in `Aad` and not the revision id (`keys.rs:19-32`).
5. Device unlock: `blob = ProtectedKey.seal(root, Aad{purpose "device-root-key", revision 1, account})`; opened once before it is kept (`device.rs:160-166, 280-290`).
6. Attachments: fresh 256-bit key and 19-byte prefix per file; STREAM BE32, 64 KiB chunks; AAD `FORMAT NUL id` for every chunk (`attachment.rs:240-281`).
7. Sync wrap: as in section 1; signed by the issuer over `transcript, nonce, sealed, meta` (`keydist.rs:167-177, 179-185, 221-272`).
8. Recovery: `lookup = HKDF(no salt, canonical code, "rightpass-recovery/1 lookup\0"||account)`; `seed = HKDF(no salt, canonical code, "rightpass-recovery/1 key\0"||account)`; proof = Ed25519 over `"rightpass-recovery/1 proof\0"||message` (`recovery.rs:9-12, 102-108, 120-160`).
9. Recovery device: seeds from HKDF over `len(code)||code||len(root)||root`, domain-separated per use (`recovery_device.rs:75-100`).
10. Workload share: `key = HKDF(salt = SHA-256(AAD), ikm = X25519(eph, workload enc key), info)`, XChaCha20-Poly1305 with the eph public key and nonce in the blob (`seal.rs:1-10, 48-51, 94-110`).
11. Split-key blob (section 7): the payload is sealed under a random 32-byte data key; that key is sealed under `HKDF(server_key || client_secret)` with a per-message salt and an AAD that binds app, subject and key id (`rightkit-vault/src/blob.rs:9-16, 73-99, 108, 128, 159-180`).
12. Sealed export (section 7): `key = Argon2id(passphrase, salt)`; XChaCha20-Poly1305 with a random 24-byte nonce; the header is authenticated (`RK/rightkit-vault-import/src/export.rs:1-5, 189-200, 211-284`).

## 4. Vectors and tests found

| Item | What exists | Source |
|---|---|---|
| HOTP | RFC 4226 Appendix D values checked in a test | `hotp.rs:173` |
| TOTP | RFC 6238 Appendix B values for SHA-1, SHA-256 and SHA-512 | `totp.rs:416-435` |
| Device session signed bytes | fixed SHA-256 digest of the bytes; the comment says the Worker test holds the same digest | `session.rs:145-152` (test module at `session.rs:118`) |
| Recovery device id | fixed 16-byte id for fixed inputs, described as "computed outside this crate" | `recovery_device.rs:202-213` |
| Recovery code cross-platform test | equality and length checks between derivations; no fixed bytes | `recovery.rs:184-200` (test module at `recovery.rs:168`) |
| Attachment | round-trip, edge lengths and altered-blob refusal tests; no fixed vector | `attachment.rs:337-460` |
| Workload share seal | round-trip tests; no fixed vector | `RK/rightkit-vault-workload/src/seal.rs:138-181` |

No fixed known-answer vector was found in the source for: Argon2id, the AUK HKDF, the XChaCha20-Poly1305 envelope and
its AAD encoding, the revision AAD, the key wrap, the enrollment bundle, the recovery Ed25519 proof, or the workload
package. `keys.rs` has no test module (checked: no `#[test]` in the file). A reviewer must therefore expect to supply
independent vectors for these. The tests of the section 7 packages were not surveyed in this pass.

## 5. Points for the specialist to examine

These are questions raised by reading the source. They are not findings that the constructions are wrong.

1. KDF parameters come from the vault file and are not part of any AAD (`keys.rs:72-112`, `vault.rs:215-226`). The validated
   range allows 19 MiB, 2 passes, 1 lane (`keys.rs:80-106`), which is the cost the doc comment calls "for tests and constrained
   hosts only" (`keys.rs:94`). Question: can an attacker who edits the file lower the cost, and what does that buy them given the Secret Key?
2. The password is used as raw UTF-8 with no normalisation (`keys.rs:390-391`). Question: is that acceptable for cross-device unlock?
3. The password rule is length only (8 characters, `vault.rs:2178-2185`).
4. Attachment AAD is `FORMAT NUL id` only (`attachment.rs:231-233`). It does not bind account, collection or item. Binding
   is indirect: the key lives in the item body. Question: is moving an attachment record between items a concern?
5. Legacy revisions bind a counter that is not authenticated as a revision id (`keys.rs:19-32`; `vault.rs:2097-2110` for the new
   path). Question: is the migration rule sound?
6. Recovery code entropy: a generated code has 32 symbols, 160 bits (`recovery.rs:31`); the minimum allowed length is 26 symbols,
   130 bits (`recovery.rs:7-8`). Question: is the minimum acceptable for an access code that can enrol a new device?
7. The recovery device's seeds depend on the root key (`recovery_device.rs:75-100`). Question: is the combination sound, and does
   a root-key change always need every recovery device replaced (`recovery_device.rs:1-20`)?
8. Workload vault password and wrap key come from the workload encryption seed on the machine (`seal.rs:129-135`;
   `broker/mod.rs:816-818`). The machine therefore holds what it needs to open its own vault file. Question: is that the intended
   trust boundary (see `docs/security-review/THREAT-MODEL.md`)?
9. The sync code states that the recipient's encryption key is public, and that the signature is what stops the server choosing a key
   (`keydist.rs:4-8`). Question: is the signed-wrap design complete, including replay across collections and epochs?
10. Nonces are random 192-bit values for every XChaCha20-Poly1305 call (`keys.rs:313-321`; `keydist.rs:72, 221-270`;
    `seal.rs:58-66`). No counter or nonce-reuse guard was found in the source reviewed.
11. Zeroisation: keys use `Zeroizing` and `Drop` (`secret.rs:10`, `attachment.rs:61-63`). Plaintext copies made by `serde_json` or
    by an OS call were not traced in this pass.
12. Split-key blob (section 7): the server half is released by the entitlement service to the signed-in subject
    (`rightkit-vault/src/lib.rs:4-6`). Question: what may the service operator do with the server key, and is a
    server-side release log or rotation in place?
13. Sealed export (section 7): the import side accepts an Argon2 memory of up to 256 MiB (`export.rs:33`). Question: is that bound
    the right trade against a hostile file, and is the header fully covered by the AAD (`export.rs:200`)?

## 6. Scope not covered here

* The app's Rust crates in `APP/crates/` beyond the workload broker wrapper, and the browser, passkey and SSH code (section 7 gives
  the packages and their citations, without review).
* The web vault (`rightkit-vault-wasm`, now `0.1.6` in the RightKit tree; the app pins `=0.1.3` in `APP/web/wasm/Cargo.toml:20`)
  and the sync Worker (`sync-worker`), which are later packets.
* Primitive crate source. Versions are in `docs/security-review/DEPENDENCY-LICENCES.md`.
* Any running test, build or timing measurement.

## 7. Packages added or changed since the first pack

Each row names the package, its version in the RightKit tree, where the app pins it, and the source that the pack relies on.
None of these was reviewed beyond the cited lines. The app pins are read from manifests; `APP/Cargo.lock` lags them (see
`DEPENDENCY-LICENCES.md`, section 7).

| Package (RK version) | Role (from its own crate header) | Crypto or key material | Source |
|---|---|---|---|
| `rightkit-vault` (0.3.0) | Split-key secret sync for a small map of secrets; the blob sits in the user's cloud app folder | Section 3, item 11; server key `rightkit-vault/src/keys.rs:31-37, 62-67`; client secret in the OS store `rightkit-vault/src/keys.rs:93-95, 262-305` | `rightkit-vault/src/lib.rs:1-12`; `rightkit-vault/src/blob.rs:9-16`. No app manifest pins it. |
| `rightkit-vault-import` (0.2.0) | Import of NordPass, 1Password, Bitwarden, KeePass, FIDO CXF exports; sealed export | Argon2id and XChaCha20-Poly1305 for the sealed export (section 3, item 12); Bitwarden encrypted JSON: PBKDF2-SHA256 or Argon2id, AES-256-CBC and HMAC-SHA256, MAC checked before decryption (`rightkit-vault-import/src/bitwarden_encrypted.rs:1-4`) | `rightkit-vault-import/src/export.rs:1-12, 27-33, 189-200, 255-269`; `rightkit-vault-import/src/bitwarden_encrypted.rs:1-13`. App lock entry 0.1.1 (older). |
| `rightkit-vault-health` (0.2.0) | Reuse, weak, old and missing-2FA checks; opt-in breach check | Only the first 5 hex characters of the SHA-1 of a password leave the device; the rest is compared locally (`rightkit-vault-health/src/breach.rs:1, 7, 14`); `DisabledBreachChecker` keeps the network off (`rightkit-vault-health/src/breach.rs:27`) | `rightkit-vault-health/src/breach.rs:1-40`. No app manifest pins it. |
| `rightkit-vault-engine` (0.1.0) | What the app's engine process adds around the vault command set: import and export, health, passkey provider service, browser lock signal, one SSH endpoint per paired agent | Delegates to the crates above (table at `rightkit-vault-engine/src/lib.rs`) | `rightkit-vault-engine/src/lib.rs:1-14`; `APP/crates/engine/Cargo.toml:33` |
| `rightkit-vault-ssh` (0.2.0) | SSH agent protocol, sign only, per-key policy | Ed25519 seed `rightkit-vault-ssh/src/keys.rs:28, 232, 269`; P-256 sign `rightkit-vault-ssh/src/keys.rs:245`; sign `rightkit-vault-ssh/src/keys.rs:219`; a key is listed only when the owner marks it exposable (`rightkit-vault-ssh/src/policy.rs:14`) | `rightkit-vault-ssh/src/keys.rs:219-270`; `rightkit-vault-ssh/src/policy.rs:14`; `APP/crates/engine/Cargo.toml:39` |
| `rightkit-passkeys` (0.2.1) | Platform-neutral ES256 passkey authenticator core | P-256 private key `rightkit-passkeys/src/credential.rs:58` (Zeroizing), `SigningKey::from_slice` `rightkit-passkeys/src/credential.rs:156`, base64url in the JSON record `rightkit-passkeys/src/credential.rs:275, 319`; assertion is DER ECDSA over `authenticatorData \|\| clientDataHash` (`rightkit-passkeys/src/lib.rs:6-10`). Storage path through the vault not traced. | `rightkit-passkeys/src/lib.rs:1-12`; `rightkit-passkeys/src/credential.rs:17, 58, 156, 275, 319`. App pins `=0.2.1` in `APP/crates/win-passkey/Cargo.toml`; the phones use it through `rightkit-vault-provider`. |
| `rightkit-vault-provider` (0.1.0) | Shared core of a vault's platform providers: open with a root key the host released after user verification; list, reveal and save logins; create and sign passkeys | Root key arrives in memory from the host (`rightkit-vault-provider/src/lib.rs:5-6`); privileged-origin rules: an origin is believed only with a client data hash, and a hash is accepted only with a privileged origin (`rightkit-vault-provider/src/caller.rs:15-18`); `create_passkey` takes the root key (`rightkit-vault-provider/src/ops.rs:346-349`) | `rightkit-vault-provider/src/lib.rs:1-12`; `rightkit-vault-provider/src/caller.rs:1-25`. App pins `=0.1.0` in `APP/crates/android-ffi/Cargo.toml` and `APP/crates/apple-ffi/Cargo.toml`. |
| `rightkit-vault-native-host` (0.1.3) | Browser native-messaging host; the extension holds no key | Framing cap `rightkit-vault-native-host/src/frame.rs:7` (64 KiB); caller allowlist from the host manifests, empty or malformed fails closed (`rightkit-vault-native-host/src/identity.rs:8-11, 31-32, 161-198`). The command line is an assertion, not a credential (`rightkit-vault-native-host/src/lib.rs:10-13`). | `rightkit-vault-native-host/src/identity.rs`, `rightkit-vault-native-host/src/frame.rs`, `rightkit-vault-native-host/src/protocol.rs:372-405`; `APP/crates/browser-host/Cargo.toml:17` |
| `rightkit-vault-agent` (0.2.0), `rightkit-vault-connectors` (0.2.0), `rightkit-vault-mcp` (0.1.0) | Agent access: grants, approvals, receipts, typed connector actions, the MCP tool surface. No read method for a credential. | Not crypto. Pending requests expire after 600 s (`rightkit-vault-agent/src/agent.rs:155`) | `rightkit-vault-agent/src/agent.rs:18-37, 155-181`; `rightkit-vault-connectors/src/lib.rs:1-8`; `rightkit-vault-mcp/src/lib.rs` header |
| `rightkit-vault-cli` (0.1.0) | Library for a vault command-line program; every secret use waits for an owner approval in the app window | Not crypto | `rightkit-vault-cli/src/lib.rs:1-6`; `APP/crates/cli/Cargo.toml:21` |
| `rightkit-qa-host` (0.1.0) | Dev-only session of an app's private dev entry point; not in any shipped build | Not crypto | `rightkit-qa-host/src/lib.rs:1-3`. No app manifest pins it. |

## 8. Corrections made in this pass (against the first draft)

* Section 1, workload keys: the seeds' origin was "not traced" in the first draft. It is now traced: `broker/enroll.rs:59-60`.
* Section 1, workload wrap and password derivations: `broker/mod.rs:816` is the wrap-key derivation and `:818` the password
  derivation. `:812` is the `BrokerHook` construction. The first draft's claim that `:816-818` is the hook construction was wrong
  for the file as read on this pass.
* Section 1, Secret Key wrap: the load and save sites are `broker/mod.rs:169` and `:178`.
* Section 2, checkpoint, recovery state, backup and the drill record were given without their crate or the exact line; now cited
  with the file (`driver/...`, `checkpoint.rs:15`).
* Section 5, item 6: a generated recovery code has 160 bits (`recovery.rs:31`), not 130; the 130-bit figure is the minimum.
* Section 5, item 10: the nonce site `keydist.rs:72` was added.
* Section 4: the `keys.rs` "no test module" statement was checked (no `#[test]` in the file) and kept.
* Section 6: the web vault crate version and the app's pin were added.
* Round two (same day): section 7 rows now give full crate paths; a bare `keys.rs`, `credential.rs`, `blob.rs`, `ops.rs`,
  `identity.rs` or `agent.rs` in that table resolves to the named crate only. The provider `create_passkey` cite moved from
  `ops.rs:210-213` (a different function) to `ops.rs:346-349`. The recovery verifier cite now names the derivation and the
  verifier accessors (`recovery.rs:129, 133, 143-144`). Sections 1 to 5 were spot-checked against the tree this round (a sample of the cites, not all); no other wrong cite was found in those checks.
