# Ward Cryptography Review Pack

**Status (28 December 2026):** Prepared from pinned source (`Orthic-Labs/ward` `main @ 9a72746` / `9a727460b963d0f93dd7b35cf6de1cba63d985fe`, RightKit `main @ 24877c619a`, and published RightKit crates locked in `Cargo.lock` and `web/wasm/Cargo.lock`). No independent review has occurred yet. Nothing in this document certifies any construction, and **the storage and key formats are intentionally unfrozen** until the outside specialist completes review and decides the four mandatory pre-freeze questions in §5.

No Rust builds, compilations, or test executions were run to produce this pack. Every file path, version, schema, constant, and AAD layout below was verified directly against the published crate source in the Cargo registry cache and the pinned Ward and RightKit trees.

**Corrections, 29 December 2026.** Version pins, the sync Worker's migrations, the chooser index (section 2.2) and the KDF question (section 6.1) were re-read against the versions `feat/cf-setup-relay-and-signin-apps` pins (`docs/security-review/WHAT-SHIPS.md`). Line citations elsewhere were not re-read. The known-answer rows in section 4 name the versions their vectors were made with. This packet describes format 2 with a Secret Key; the locked architecture (`docs/plans/2026-12-29-audit/06-CONTRACTS.md`, C1 and C5) replaces it with format 3, which has none.

## Roots, Versions, and Encoding Conventions

* **`WARD`** = `Orthic-Labs/ward` at `main @ 9a72746` (28 December 2026); **`RIGHTKIT`** sync server/worker baseline = `bogusyogi/rightkit` at `main @ 24877c619a`.
* **Published RightKit crates cited below (crates.io, `MIT OR Apache-2.0`):**
  * `rightkit-password-vault 0.3.7` (`keys.rs`, `vault.rs`, `vault/record_store.rs`, `vault/chooser_index.rs`, `vault/selected_read.rs`, `vault/rotation.rs`, `secret.rs`, `device.rs`, `attachment.rs`, `engine.rs`, `revealable.rs`, `hotp.rs`, `totp.rs`, `kat.rs`).
  * `rightkit-vault-sync 0.2.1` (`codec.rs`, `identity.rs`, `keydist.rs`, `enroll.rs`, `session.rs`, `checkpoint.rs`, `recovery.rs`, `recovery_device.rs`, `native_authority.rs`, `http.rs`, `driver/backup.rs`, `driver/recovery.rs`, `kat.rs`).
  * `rightkit-vault-engine 0.5.1` (feature `assembly`: native SQLite record store is the sole default storage backend; `WARD_DEV_NATIVE_RECORD_STORE` removed), `rightkit-vault-provider 0.1.3`, `rightkit-vault-provider-ffi 0.3.1` (ABI 6), `rightkit-vault-wasm 0.4.0`, `rightkit-vault-workload 0.1.2`, `rightkit-passkeys 0.2.6`, `rightkit-vault-import 0.2.2`, `rightkit-vault-health 0.2.0`, `rightkit-vault-ssh 0.2.0`, `rightkit-vault-native-host 0.2.0`, `@rightkit/vault-web 0.6.2`.
  * The sync Worker Ward deploys is `rightkit-vault-sync-worker 0.2.0` with `rightkit-vault-sync-server 0.2.0`, built from RightKit `c429d754` and shipped in `@rightkit/cloudflare-workers 0.1.0` (D1 `DB_0` + R2 `BLOBS`, migrations `0001..0007.sql` in `crates/rightkit-vault-sync-worker/migrations/`). Later RightKit source adds `0008_file_tombstones.sql`, which Ward does not ship.
  * `RightKitSwift 0.17.0` (pinned in `apple/Package.resolved` at `56a5df599cf1b445a4626ac4d93137370e7edc1d`).
* **Length-prefixed encodings:**
  * **Vault `Aad` / `RevAad` framing (`rightkit-password-vault 0.3.7`, `keys.rs:250-267, 295-311`):** Each string field is encoded as a **4-byte big-endian `u32` byte length** followed by raw UTF-8 bytes, followed by a final **8-byte big-endian `u64`** (`revision` or `epoch`).
  * **Sync / Workload / Web PRF `Enc` framing (`rightkit-vault-sync 0.2.0`, `codec.rs`; `rightkit-vault-workload 0.1.2`, `text.rs`; `rightkit-vault-wasm 0.3.2`, `crypt.rs`):** Domain string first, then each string/byte field as an **8-byte big-endian `u64` byte length** followed by its bytes; integer fields are **8-byte big-endian `u64`**.
* **Primitives in use:**
  * Password stretching: **Argon2id v0x13** (`argon2` crate).
  * Key derivation: **HKDF-SHA-256** (`hkdf`, `sha2`).
  * AEAD: **XChaCha20-Poly1305** (`chacha20poly1305`, 256-bit keys, 192-bit random nonces, 128-bit tags).
  * Streaming attachment AEAD: **XChaCha20-Poly1305 STREAM BE32** (`aead-stream` crate, 19-byte random nonce prefix + 4-byte BE chunk counter + 1-byte last-chunk flag, 64 KiB plaintext chunks).
  * Local encrypted chooser index: **SQLCipher** via `rightkit-db` with a 32-byte raw key independent of the vault root key.
  * Signatures & key agreement: **Ed25519** (`ed25519-dalek`, strict verification), **X25519** (`x25519-dalek`), **ECDSA P-256 / ES256** (`p256`, passkeys and SSH).
  * OTP & hashing: **SHA-256**, **HMAC-SHA1/256/512** (RFC 4226 HOTP, RFC 6238 TOTP), **SHA-1** (opt-in k-anonymity breach-check 5-hex-char prefix only).
  * Randomness: OS CSPRNG via `getrandom` (`secret.rs:82`, `attachment.rs:244`).
* **Pre-rename wire domain literals:** Several published crates still contain pre-rename lowercase ASCII domain constants (such as `rightpass-recovery/1`, `rightpass-web/enroll-transcript/1`, `rightpass-web/prf-wrap/1`, `rightpass-workload/share/1`) and the constant `AGENT_COLLECTION` (`vault.rs:102`). They are quoted verbatim below because changing them alters cryptographic outputs; any rename belongs to the post-review format freeze.

---

## 1. Key Hierarchy

```text
User Password (UTF-8, >= 8 chars) ──Argon2id(salt, kdf)──┐
                                                         ├──HKDF-SHA256(salt = SecretKey)──> Account Unlock Key (AUK, memory only)
Secret Key (256-bit CSPRNG; OS store + Emergency Kit) ───┘                                       │ wraps (XChaCha20-Poly1305)
                                                                                         Account Root Key (256-bit random)
                                                                                            ├── wraps Collection Key (256-bit random, per epoch)
                                                                                            │      ├── seals Collection Name
                                                                                            │      └── wraps Item Key (256-bit random, per revision)
                                                                                            │             └── seals Item Body (JSON; holds Attachment keys, TOTP seeds, passkey private keys)
                                                                                            │                    └── Attachment Key (256-bit) + 19B prefix ──STREAM BE32──> Sealed Attachment
                                                                                            ├── seals Local Records (device-local envelopes)
                                                                                            ├── sealed by OS-bound ProtectedKey ──> <vault>.device (Touch ID / Windows Hello)
                                                                                            └── sealed by WebAuthn PRF HKDF key ──> Web remembered-browser wrap

Chooser Index Key (256-bit random, local OS keystore ONLY, never synced, independent of Root Key) ──SQLCipher──> Device-local encrypted origin index
```

| Key / Secret | Size & Source | Storage / Custody | Wrapping or Derivation | Source Citation |
|---|---|---|---|---|
| **Secret Key** | 256 bits, CSPRNG | OS credential store (`SecretKeyStore` / `OsKeyStore`); displayed once as Emergency Kit (`RK1-` + 52 Crockford base32 symbols); **never** stored in the vault file or sync log | HKDF salt input to AUK | `rightkit-password-vault 0.3.7` `keys.rs:115-199`, `engine.rs:107-140` |
| **Password** | UTF-8 text, ≥ 8 Unicode scalar values (`chars().count() >= 8`) | Never stored | Argon2id password input (raw UTF-8 bytes; **no Unicode normalization** today — see §5 Decision 1) | `vault.rs:2387-2392`, `keys.rs:390-391` |
| **Argon2 Salt** | 16 bytes, random per vault | Vault header field `salt` (32 lower-case hex chars) | Argon2id salt | `keys.rs:69, 364-368` |
| **KDF Parameters** | `memory_kib`, `iterations`, `lanes` | Vault header field `kdf` (default recommended: 64 MiB, 3 passes, 4 lanes; minimum accepted: 19 MiB, 2 passes, 1 lane; max: 1 GiB, 16 passes, 16 lanes) | Validated by range (`KdfParams::validate`); **not** currently bound in AAD (see §6.1) | `keys.rs:72-113` |
| **Stretched Password** | 32 bytes, Argon2id v0x13 | Memory only (`Zeroizing<[u8; 32]>`) | HKDF IKM | `keys.rs:382-392` |
| **Account Unlock Key (AUK)** | 32 bytes | Memory only (never persisted) | `HKDF-SHA256(salt = SecretKey, ikm = stretched, info = "rightkit-password-vault/1 account-unlock-key\0" \|\| account_id)` | `keys.rs:371-400` |
| **Account Root Key (`RootKey`)** | 32 bytes, CSPRNG | Wrapped under AUK in vault header `root_key`; optionally wrapped under OS `ProtectedKey` (`<vault>.device`) or WebAuthn PRF | Wraps collection keys and local records | `secret.rs:118`; `vault.rs:842, 1043, 1102` |
| **Collection Key (per epoch)** | 32 bytes, random per epoch (`1, 2, ...`) | `collections[].key` and `collections[].old_keys[]`, wrapped under Account Root Key | Wraps per-revision item keys; seals collection name | `vault.rs:561-586, 1190, 1379` |
| **Item Key (per revision)** | 32 bytes, random per revision | `revisions[].key`, wrapped under the revision's collection epoch key | Seals revision body (`revisions[].body`) | `vault.rs:2135-2149, 2235-2295` |
| **Local Record Key** | Account Root Key | `extra["local"]` map in vault header | Seals device-local records (`purpose: "local-record"`) | `vault/rotation.rs:6, 30-38` |
| **Chooser Index Key** | 32 bytes, CSPRNG, **independent** of Account Root Key | Local OS credential store only; never synced | SQLCipher raw key (`DbOptions::with_raw_key`) for device-local encrypted origin index | `vault/chooser_index.rs:1-2, 20-36` |
| **Device Unlock Blob** | Account Root Key sealed by OS-bound `ProtectedKey` | Sibling file `<vault>.device` (never synced) | Secure Enclave P-256 (macOS) or Windows Hello key credential (Windows, `LESS_PROTECTED = true`) | `device.rs:34-52, 159-168`; `keys.rs:34-54` |
| **Attachment Key & Nonce Prefix** | 32-byte random key + 19-byte random STREAM prefix per attachment | Inside item secret field `attachment.<id>` (sealed inside item body; refused by `revealable::is_revealable`) | XChaCha20-Poly1305 STREAM BE32 over 64 KiB chunks | `attachment.rs:38-58, 240-281`; `revealable.rs:10-19` |
| **Web PRF Wrap Key** | 32 bytes | Memory only (`Zeroizing`) | `HKDF-SHA256(salt = kdfSalt (32B), ikm = prfOutput (32B), info = Enc("rightpass-web/prf-wrap/1", 1, account, deviceId, credentialId, "vault"\|"canary"))` | `rightkit-vault-wasm 0.3.2` `prf.rs:1-27` |
| **Recovery Code** | `RPR1-` + 26–52 Crockford base32 symbols (130–260 bits; generated = 32 symbols = **160 bits**) | Shown once; never stored by sync crate or server | Derives recovery lookup ID, recovery verifier Ed25519 seed, and (with Root Key) recovery device keys | `rightkit-vault-sync 0.2.0` `recovery.rs:9-33, 120-160` |
| **Recovery Lookup ID & Verifier** | 32-byte lookup ID (hex); Ed25519 public key verifier | Sync server (`v2_recovery.verifier`) | `HKDF-SHA256(salt = none, ikm = canonical_code, info = "rightpass-recovery/1 lookup\0" \|\| account)` and `"... key\0" \|\| account` | `recovery.rs:9-27, 102-153` |
| **Recovery Device Keys** | Ed25519 + X25519 32-byte seeds | Roster entry on sync server (public keys only); re-derived deterministically during recovery | `HKDF-SHA256(salt = none, ikm = len(code)\|\|code\|\|len(root)\|\|root, info = Enc("rightkit-vault-sync/recovery-device/1 sign"\|"... enc", account))` | `recovery_device.rs:12, 35-36, 64-100` |
| **Sync Device Keys** | Random 32-byte Ed25519 signing seed + 32-byte X25519 encryption seed | Device credential store (`com.orthiclabs.ward.sync`) | `DeviceId` = first 16 bytes of `SHA-256(Enc("rightkit-vault-sync/device-id/1", sign_pub, enc_pub))` | `identity.rs:18-25` |
| **Collection Key Wrap** | Ephemeral X25519 per recipient device; Ed25519 signature by issuing device | Relayed in sync log (`v2_log`); server cannot decrypt | `HKDF-SHA256(salt = SHA-256(wrap.transcript()), ikm = X25519(eph, recipient_enc_pub), info = "rightkit-vault-sync/wrap/1 key")`, XChaCha20-Poly1305 | `keydist.rs:35-40, 179-185, 256, 307` |
| **Enrollment Bundle Key** | Ephemeral X25519 to new device's X25519 public key | Relayed through short-lived pairing slot (`v2_pair_messages`) | `HKDF-SHA256(salt = transcript, ikm = X25519(eph, new_enc_pub), info = "rightpass-web/enroll-bundle/1 key")` | `enroll.rs:7-37` |
| **Workload Keys & Share Keys** *(parked for v1)* | Random 32-byte `sign_seed` + `enc_seed` generated on workload host; ephemeral X25519 per share | Workload machine owner-only state dir; issuer keys in owner OS store (`com.orthiclabs.ward.workload`) | Share key: `HKDF-SHA256(salt = SHA-256(AAD), ikm = X25519(eph, workload_enc_pub), info = "rightpass-workload/share/1 key")`. Local vault password/wrap derived from `enc_seed` | `rightkit-vault-workload 0.1.2` `seal.rs:6-28`, `broker/mod.rs:78-81`, `owner.rs:73` |

---

## 2. Formats, SQLite Per-Revision Record Store, Chooser Index, and Exact AAD Tuples

### 2.1 Portable Vault Snapshot vs. Native SQLite Per-Revision Record Store

* **Portable Vault File (`rightkit-password-vault/2`, legacy `rightkit-password-vault/1` still parsed and migrated in memory on open):** JSON document carrying `{ format, account, kdf, salt, root_key, collections, items, ...extra }`. Used for portable sealed backups (`.rkbackup`), sealed exports, and web/WASM interchange. Hard cap: `MAX_VAULT_BYTES = 256 MiB`, `MAX_BODY_BYTES = 500 KiB`, `MAX_SYNCED_BODY_BYTES = 250 KiB`, `MAX_ENVELOPE_BYTES = 1 MiB`, `MAX_REVISIONS_PER_ITEM = 256`, `MAX_PARENTS = 16` (`vault.rs:86-106`).
* **Native SQLite Per-Revision Record Store (`rightkit-password-vault 0.3.7`, `vault/record_store.rs` — sole default storage backend at `9a72746`; `WARD_DEV_NATIVE_RECORD_STORE` removed):**
  * **Cryptographic boundary:** SQLite **never** receives unlocked keys or plaintext item bodies. Every `header` blob and `vault_revisions.envelope` blob contains the exact same sealed XChaCha20-Poly1305 envelopes as the portable format (`record_store.rs:1-5`).
  * **Database identification & invariants:** SQLite magic `SQLite format 3\0`, `PRAGMA application_id = 0x52504b52` (`RPKR`), `PRAGMA user_version = 2`, `PRAGMA journal_mode = DELETE` (rollback journal — **not** WAL; verified on every open and refused otherwise), `PRAGMA synchronous = FULL`, `PRAGMA foreign_keys = ON` (`record_store.rs:25-27, 90-108, 129-140, 264-266, 315-317`).
  * **Strict tables (`record_store.rs:35-56`):**
    * `vault_header (slot INTEGER PRIMARY KEY CHECK (slot = 1), store_id TEXT NOT NULL, generation INTEGER NOT NULL CHECK (generation > 0), header BLOB NOT NULL) STRICT` — stores `SealedHeader` JSON with `items: []`, `store_id` (`store_<random>`), and monotonically increasing `generation`.
    * `vault_items (id TEXT PRIMARY KEY NOT NULL, position INTEGER NOT NULL CHECK (position >= 0), collection TEXT NOT NULL) STRICT, WITHOUT ROWID` + index `vault_items_order(position)`.
    * `vault_revisions (item_id TEXT NOT NULL REFERENCES vault_items(id) ON DELETE CASCADE, id TEXT NOT NULL, position INTEGER NOT NULL CHECK (position >= 0), envelope BLOB NOT NULL, PRIMARY KEY (item_id, id)) STRICT, WITHOUT ROWID` + index `vault_revisions_order(item_id, position)`.
  * **Per-record caps:** `MAX_HEADER_BYTES = 8 MiB`, `MAX_REVISION_BYTES = 16 MiB`, `MAX_VAULT_BYTES = 256 MiB` (`record_store.rs:32-33`).
  * **Concurrency & crash safety:**
    * Initialization (`initialize`, `record_store.rs:459-531`) builds in an exclusive private staging directory, verifies exact byte-for-byte readback, and publishes atomically via `AtomicWriter::create_new_private` with SHA-256 verification.
    * Targeted single-item writes (`persist_item`, `record_store.rs:584-644`) open an `IMMEDIATE` transaction, CAS-increment `generation` guarded by `WHERE slot = 1 AND generation = ? AND store_id = ?`, and mutate only the changed item's rows — leaving unrelated items and their histories untouched. On any failed/uncertain write, `Stamp::invalidated` permanently invalidates the in-memory handle.
    * Read-only providers (`read`, `read_candidates`) open strictly read-only (`open_read_only()`) and **never** create a database or roll back a hot journal. Only the owner engine path (`read_owner`, `record_store.rs:308-312`) performs writable journal recovery; read-only providers fail closed and instruct the user to open Ward to finish recovery.

### 2.2 Separately Keyed Encrypted Chooser Index (`vault/chooser_index.rs`)

* **Not attached in production (29 December):** `attach_web_chooser_index` is called only by tests, in `rightkit-password-vault 0.3.7` and `rightkit-vault-engine 0.5.1`. No shipping build writes this index, so what follows is the design and the library code, not behaviour a user has.
* **Purpose:** Allows constrained native providers (e.g., `WardAutoFill-iOS`, desktop quick chooser) to shortlist candidate logins by exact normalized origin without opening the full vault or decrypting unrelated item bodies.
* **Key separation:** Encrypted from page 1 using SQLCipher (`rightkit-db` `DbOptions::with_raw_key`) with an owner-generated random 32-byte key stored in the local OS keystore, **strictly independent** of the Account Root Key and never synced (`chooser_index.rs:1-2, 20-36`). Uses `journal_mode = DELETE` and `temp_store = MEMORY`.
* **Schema (`chooser_index.rs:57-60`):**
  * `chooser_snapshot (slot INTEGER PRIMARY KEY CHECK(slot = 1), store TEXT NOT NULL, generation INTEGER NOT NULL) STRICT`
  * `chooser_origins (origin TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY(origin, id)) STRICT, WITHOUT ROWID`
* **Projection-only invariant & bounds:**
  * Excludes non-login items and items in the reserved `AGENT_COLLECTION` (`chooser_index.rs:43-47, 71-74`).
  * Hard caps: `MAX_ROWS = 250_000`, `MAX_RESULTS = 32` per origin query (`chooser_index.rs:13-14`), and `MAX_SEALED_BYTES = 2 MiB` aggregate sealed read budget during nominated candidate lookup (`record_store.rs:262`).
  * `read_indexed_web_login_candidates` reads `(store, generation)` and up to 32 candidate `id`s from the index, then opens a single read-only SQLite transaction against the authoritative record store (`record_store::read_candidates`) that **re-verifies `(store_id, generation)` inside the same snapshot transaction** and rejects any stale index with `Error::Format("chooser index stale generation")` (`record_store.rs:269-272`). The index is never a second authority for fill: candidate metadata and passwords are always authenticated under the vault's Account Root Key via `VaultItemReader` (`selected_read.rs:144-189`).

### 2.3 Exact Verified AAD Tuples

All vault envelopes serialize as `{ "n": "<48-hex-char 24-byte nonce>", "c": "<hex ciphertext || 16-byte Poly1305 tag>" }` (`keys.rs:223-227`).

| Sealed Object | AEAD Key | Framing | Exact AAD Tuple | Source |
|---|---|---|---|---|
| **Account Root Key** | AUK | `Aad` (u32 BE lengths + u64 BE) | `("rightkit-password-vault/1", account, "root-key", "", "", 0)` | `vault.rs:551-559` |
| **Collection Epoch Key** | Account Root Key | `Aad` | `("rightkit-password-vault/1", account, "collection-key", collection_id, "", epoch)` | `vault.rs:561-569` |
| **Collection Name** | Collection Epoch Key | `Aad` | `("rightkit-password-vault/1", account, "collection-name", collection_id, "", epoch)` | `vault.rs:571-579` |
| **Item Key (Format 2)** | Collection Epoch Key | `RevAad` (u32 BE lengths + u64 BE) | `("rightkit-password-vault/2 revision", vault_id, "item-key", collection_id, item_id, revision_id, epoch)` | `keys.rs:239-267`; `vault.rs:2135-2142, 2281-2288` |
| **Item Body (Format 2)** | Per-revision Item Key | `RevAad` | `("rightkit-password-vault/2 revision", vault_id, "item-body", collection_id, item_id, revision_id, epoch)` | `keys.rs:239-267`; `vault.rs:2143-2146, 2289-2292` |
| **Item Key / Body (Legacy Format 1)** | Collection Epoch Key / Item Key | `Aad` | `("rightkit-password-vault/1", account, "item-key"\|"item-body", collection_id, item_id, rev_counter)` | `vault.rs:2266-2279` |
| **Local Record** | Account Root Key | `Aad` | `("rightkit-password-vault/1", account, "local-record", "", record_name, 0)` | `vault/rotation.rs:30-38` |
| **Device Unlock Root Blob** | OS `ProtectedKey` | `Aad` | `("rightkit-password-vault/1", account, "device-root-key", "", "", 1)` | `device.rs:34-36, 159-168` |
| **Attachment STREAM Chunk** | Per-attachment 32B Key | Raw NUL-delimited | `"rightkit-password-vault/attachment/1\0" \|\| attachment_id` *(see §5 Decision 3)* | `attachment.rs:38, 231-233, 465` |
| **Sync Collection Key Wrap** | Ephemeral X25519 HKDF key | Raw SHA-256 digest | `SHA-256(wrap.transcript())` where transcript uses `Enc("rightkit-vault-sync/wrap/1", ...)` | `keydist.rs:35, 256, 307` |
| **Sync Collection Metadata** | Collection Epoch Key | `Enc` (u64 BE lengths + u64 BE) | `Enc("rightkit-vault-sync/collection-meta/1", account, collection_id, u64 epoch)` | `keydist.rs:38, 52-58` |
| **Web Enrollment Bundle** | Ephemeral X25519 HKDF key | Raw SHA-256 digest | `transcript = SHA-256(Enc("rightpass-web/enroll-transcript/1", slot, account, approver_id, new_device_id, root_device_id, nonce_new(16B), nonce_approver(16B), u64 roster_seq, roster_hash(32B)))` | `enroll.rs:7-16, 33-34` |
| **Web PRF Root/Canary Wrap** | WebAuthn PRF HKDF key | `Enc` | `Enc("rightpass-web/prf-wrap/1", u64 1, account, device_id, credential_id, "vault"\|"canary")` | `rightkit-vault-wasm 0.3.2` `prf.rs:5-8, 26` |
| **Workload Share** *(parked)* | Ephemeral X25519 HKDF key | `Enc` | `Enc("rightpass-workload/share/1", credential_id, share_id, workload_device_id)` | `rightkit-vault-workload 0.1.2` `seal.rs:7, 26` |
| **Workload Secret Key Wrap** *(parked)* | Workload local wrap key | Raw literal bytes | `b"rightpass-workload/vault-secret-key/1"` | `broker/mod.rs:81` |

---

## 3. Constructions, OS Key Release, Recovery, and Sync Trust Model

### 3.1 Core Cryptographic Constructions

1. **Master Unlock:** `AUK = HKDF-SHA256(salt = SecretKey, ikm = Argon2id(password, salt, kdf), info = "rightkit-password-vault/1 account-unlock-key\0" || account)`; `RootKey = Unwrap_AUK(root_key, root_aad)` (`keys.rs:371-400`; `vault.rs:1043`).
2. **Collection & Item Sealing:** Each collection epoch key is wrapped under `RootKey` (`collection-key`); each revision generates a fresh 256-bit item key wrapped under the collection epoch key (`item-key`) which seals the serialized JSON item body (`item-body`). Item's outer `collection` field is checked to equal `rev.collection` before decryption (`vault.rs:2298-2304`).
3. **Attachments:** Fresh 256-bit key and 19-byte prefix per file; XChaCha20-Poly1305 STREAM BE32 in 64 KiB chunks (`aead-stream`), with per-chunk nonce `prefix (19B) || chunk_index (4B BE) || last_flag (1B)`. Both `sealed_size` and `sealed_sha256` are stored in the item's `attachment.<id>` secret field and verified on `open()`/`verify()` (`attachment.rs:240-334`). Limits: 50 MiB per file, 20 attachments per item.
4. **Sealed Portable Export (`rightkit-vault-import 0.2.1`):** `rightkit-vault-export/1` derives a key via Argon2id (minimum 12-character passphrase, import memory cap 256 MiB) and seals with XChaCha20-Poly1305 with authenticated header (`export.rs:27-33, 189-284`).
5. **Passkeys (`rightkit-passkeys 0.2.6`):** P-256 private scalar held in `Zeroizing` inside `passkey_record` (non-revealable via `revealable.rs:6, 15`); assertion produces DER ECDSA over `authenticatorData || clientDataHash`.

### 3.2 OS-Bound Key Release (Biometrics Release Keys, Not a Boolean)

* **macOS (`secure-enclave`, `device.rs:42-48`):** Account Root Key is sealed by a Secure Enclave P-256 key (`rightkit-credentials` `ProtectedKey`, one key per account `vault-root.<account>`) bound to the current Touch ID biometric set and persisted in `<vault>.device` (`rightkit-password-vault/device/1`). Enrolling verifies open-back once before keeping the record. Changing Touch ID enrollment invalidates the OS key; Ward retires `<vault>.device` and falls back to password + Secret Key.
* **Windows (`windows-hello`, `device.rs:44-52`):** Account Root Key is sealed under a wrapping key derived from a Windows Hello-gated signature. The crate explicitly exports `pub const LESS_PROTECTED: bool = cfg!(windows)` (`device.rs:16-19, 52`) because Windows Hello gates signing rather than performing a documented hardware key unwrap; the UI must disclose this weaker mode honestly.
* **iOS (`RightKitSwift 0.16.0` + `rightkit-vault-provider-ffi 0.3.1` ABI 6):** Host app stores the wrapped Account Root Key in the shared App Group Keychain (`group.com.orthiclabs.ward`) protected by Secure Enclave / biometric access control (`RightKitCredentials`). `WardAutoFill-iOS` receives the released 32-byte root key only after biometric verification, passes it into `rkvp_vault_open`, zeroes its copy, and operates strictly read-only over the App Group store (`RegistrationOnThisPath` hands passkey creation back to the `Ward` host app).
* **Linux:** Explicitly unsupported for v1; `MECHANISM = "none"` (`device.rs:46-48`). No biometric guarantee is claimed on Linux.

### 3.3 Recovery Design

* **Emergency Kit (`RK1-`):** 256-bit Secret Key printed/stored by the owner. Combined with the password, it unlocks any local vault or `.rkbackup` completely offline without Orthic or any server.
* **Portable Sealed Backups (`driver/backup.rs`, `driver/recovery.rs`):** Produces `rkbackup-<account tag>-<unix seconds>.rkbackup` + `rkbackup-<account tag>-files/` (sealed attachments). `vault.backup.restore` refuses non-empty slots (`vault_exists`, `driver/recovery.rs:882-903`), verifies password + Secret Key in memory before writing, and **leaves sync disabled** while renaming any old sync state so an older backup cannot propagate deletions to newer synced devices.
* **Server-Assisted Recovery (`/v2/recovery/*`, `recovery.rs`, `recovery_device.rs`):**
  * The sync server holds **only** the Ed25519 public `verifier` (`v2_recovery.verifier`), monotonic `generation`, `state` (`active` | `claimed`), opaque vault header JSON (`meta`), and recovery statements — never the recovery code or any decryption key.
  * Claiming recovery requires proving possession of the recovery code (Ed25519 signature over `"rightpass-recovery/1 proof\0" || challenge`), transitions `state` to `claimed` (failing closed on crash), and increments `generation` monotonically.
  * Re-enrolling a fresh device derives deterministic recovery device keys from **both** the canonical recovery code and the unwrapped Account Root Key (`recovery_device.rs:64-100`). Consequently, neither a compromised sync server nor a stolen recovery code alone can decrypt the vault or silently enroll a device without the owner's password and Secret Key.
  * Service lockout/reset is strictly separated from vault decryption: no account reset path can unwrap the vault.

### 3.4 Sync Trust Model (`rightkit-sync-v2/1`) and Portable Rust Sync Server / Workers WASM Host

* **Wire contract:** `rightkit-sync-v2/1`, implemented by `rightkit-vault-sync 0.2.1` (client) and the merged portable Rust sync server `rightkit-vault-sync-server` (`MemorySyncStore`, `SqliteSyncStore`, native `selfhost` HTTP binary) together with the Cloudflare Workers Rust WASM host `rightkit-vault-sync-worker` (`worker 0.10.0`, D1 `DB_0` + R2 `BLOBS`, migrations `0001..0007.sql` in `crates/rightkit-vault-sync-worker/migrations/`).
* **Unified Rust sync server (RightKit `main @ 24877c619a`):** The retired TypeScript sync carrier has been removed. Both user-owned Cloudflare Workers deployments (`rightkit-vault-sync-worker` over `D1SyncStore` + `R2BlobStore`) and native self-host deployments (`rightkit-vault-sync-server` with `SqliteSyncStore` + `FsBlobStore` via the `selfhost` HTTP binary) run the same portable Rust `SyncService` core. Orthic hosts zero user vaults or sync services.
* **Integrity & anti-tampering controls:**
  * **Signed append-only roster (`v2_roster`):** Gap-free sequence (`seq = 1..`), hash-chained (`prev_hash` -> `hash`), signed by an active roster device (`Enroll` / `Revoke`).
  * **Hash-chained operation log (`v2_log`):** Gap-free `seq`, hash-chained `link = H(prev_link, seq, op_id)`, carrying opaque ciphertext blobs (`SignedOp`).
  * **Signed collection key wraps (`keydist.rs`):** Ephemeral X25519 wraps are signed with the issuing device's Ed25519 key and verified strictly against the local verified roster; this prevents a hostile server from substituting its own collection key. Revoking a device sets a `RotationDemand` blocking new writes until a new collection epoch is issued (`keydist.rs:9-18`).
  * **Signed device checkpoints (`checkpoint.rs`, `v2_devices`):** Devices sign and pin their highest verified log sequence and refuse server rollback or fork (`Rollback` / `Fork`).
  * **Fail-closed server verification & strict Ed25519 pre-check:** Both native `DalekVerifier` and Cloudflare `WebCryptoEd25519Verifier` run pure-Rust `check_strict_ed25519_inputs` / `check_strict_ed25519_pubkey` before cryptographic verification (rejecting non-canonical compressed Edwards y-coordinates `y >= p`, off-curve points, small-order keys/R points, and `S >= L`). On Cloudflare Workers, `WebCryptoEd25519Verifier` delegates curve verification to Cloudflare's BoringSSL `SubtleCrypto` and fails closed (`503 ed25519_unavailable`) if WebCrypto Ed25519 is unavailable (`crates/rightkit-vault-sync-worker/src/webcrypto.rs`). Missing `RECOVERY_APP` fails closed (`403 app_not_allowed`), single-owner deployments permanently lock `v2_deployment_owner` (`0005_single_owner_claim.sql`), and all client HTTP requests enforce `https://{host}` (`http.rs:45-63, 185`).
  * **Honest limitation:** A malicious sync server can always withhold availability, and an isolated fresh device joining without an out-of-band trusted checkpoint anchor cannot detect a coherent server-wide stale snapshot.

### 3.5 Protocol Metadata Visible to the Sync Server

Grounded directly in `crates/rightkit-vault-sync-worker/migrations/0001_init.sql` through `0007_deployment_secrets.sql` (RightKit `c429d754`, the commit the shipped Worker was built from), `crates/rightkit-vault-sync-server/src/service.rs`, and `crates/rightkit-vault-sync-worker/src/r2_store.rs`:

| Storage Table / Bucket | Plaintext Metadata Visible to Sync Server / Cloudflare Account | Explicitly NOT Visible (Encrypted or Never Sent) |
|---|---|---|
| `v2_deployment_owner` | `singleton`, `app`, `account_id`, `root_device`, `claimed_at` (permanent single-owner claim lock from `0005_single_owner_claim.sql`) | Private keys, vault passwords, Secret Key, item contents |
| `v2_roster` | `app`, `account_id`, `seq`, `hash`, `prev_hash`, `action` (`Enroll`\|`Revoke`), `device` ID, `signer` ID, `log_seq`, signed `RosterEntry` JSON (device public Ed25519/X25519 keys), `created_at` | Private device keys, vault passwords, Secret Key, item contents |
| `v2_devices` | `app`, `account_id`, `device` ID, Ed25519 `sign_key`, `enrolled_seq`, `revoked_seq`, `revoked_at`, `ck_counter`, `ck_seq`, `ck_body`, `ck_at` | Decrypted vault state or item heads |
| `v2_log` | `app`, `account_id`, `seq`, `op_id` (envelope hash), `link`, `prev_link`, `device` ID, **`size_bytes`** (ciphertext length), `bytes_cum`, `op` (SignedOp outer JSON), `created_at`, tombstone vs. non-null ciphertext | Item titles, origins/URLs, usernames, passwords, notes, cards, TOTP/HOTP seeds, passkey private keys, collection names (sealed under `collection-meta/1`) |
| `v2_pair_slots` & `v2_pair_messages` | `slot` ID, `app`, `account_id`, `secret_hash` (SHA-256 of 16B invitation secret), `created_at`, `expires_at`, message count `next_n`, `sender` (`new`\|`approver`), `kind` (`request`\|`offer`\|`reveal`\|`draft`\|`countersignature`\|`bundle`), message sizes/timestamps | Invitation secret plaintext, Account Root Key inside sealed enrollment bundle |
| `v2_recovery` & `v2_recovery_tokens` | `app`, `account_id`, Ed25519 `verifier`, `generation`, `state` (`active`\|`claimed`), `claimed_at`, `meta` (vault header JSON containing `kdf`, `salt`, wrapped `root_key`, wrapped `collections`), `statements`, `webauthn` public key descriptors, hashed session tokens (`SHA-256`), `lookup` ID, timestamps | Recovery code plaintext, password, Secret Key, unwrapped Root Key |
| `v2_files` & `v2_file_usage` | `app`, `account_id`, file `id`, `size`, ciphertext `sha256`, reserved or committed state, timestamps, per-account file count and bytes (`0006_file_ledger.sql`) | File names, types, keys, plaintext |
| `v2_deployment_secrets` | A server-generated token-signing secret for a single-owner Worker (`0007_deployment_secrets.sql`). Anyone who can read the database can read it | Vault keys, passwords |
| `v2_throttle` | `scope`, `app\|account_id` or truncated address hash, window counters, lockout strikes & `until` timestamp | Raw client IP (stored only as truncated hash in throttle table; Cloudflare edge logs remain under the user's Cloudflare account settings) |
| R2 Bucket `BLOBS` (`<app>/<account_id>/v2-files/<id>`) | Random 32-hex attachment `id`, sealed byte length (`size`), `uploaded` Unix ms timestamp, `x-rightkit-sha256` of ciphertext | Attachment filename, MIME type, attachment key, STREAM nonce prefix, plaintext bytes |

---

## 4. Known-Answer Test (KAT) Vectors and Existing Test Coverage

### 4.1 Existing Fixed Vectors & Cryptographic Tests in Published Crates

| Area | What Exists Today | Source Citation |
|---|---|---|
| **HOTP** | RFC 4226 Appendix D fixed vectors | `rightkit-password-vault 0.3.7` `src/hotp.rs:173` |
| **TOTP** | RFC 6238 Appendix B fixed vectors (SHA-1, SHA-256, SHA-512) | `rightkit-password-vault 0.3.7` `src/totp.rs:435-445` |
| **KDF Parameter Bounds** | Unit test asserting weak/excessive Argon2id params are refused | `rightkit-password-vault 0.3.7` `src/keys.rs:403-423` |
| **Attachment STREAM Layout** | Hand-constructed XChaCha20-Poly1305 BE32 chunk layout check, edge lengths, truncation/swap/bit-flip refusals (random key per run) | `rightkit-password-vault 0.3.7` `src/attachment.rs:337-481` |
| **Reveal Refusal Policy** | Unit tests verifying `totp_seed`, `totp`, `hotp_seed`, `passkey_record`, `attachment.*` return `false` / `not_revealable` | `rightkit-password-vault 0.3.7` `src/revealable.rs:29-54`, `src/engine.rs:2446-2526` |
| **Device Session Signed Bytes** | Fixed SHA-256 digest of canonical signed bytes (matched by `rightkit-vault-sync-server` device-session verification tests) | `rightkit-vault-sync 0.2.0` `src/session.rs:143-152` |
| **Recovery Device ID** | Fixed 16-byte `DeviceId` for fixed synthetic code `RPR1-0123-...`, root key `[9; 32]`, `acct_kat_1` | `rightkit-vault-sync 0.2.0` `src/recovery_device.rs:205-230` |
| **Recovery Code Proof** | Canonicalization, cross-platform derivation consistency, Ed25519 proof verify, adversarial refusals | `rightkit-vault-sync 0.2.0` `src/recovery.rs:168-245` |
| **Workload Share Seal** | Round-trip & mismatch refusal tests (no fixed static vector) | `rightkit-vault-workload 0.1.2` `src/seal.rs:138-181` |

### 4.2 Cross-Target KAT Vector Anchor Table (Shipped in `0.3.7` / `0.2.0` from Lane F `96f5e5379`)

<!-- KAT-ANCHOR-START: Populated from RightKit Lane F commit 96f5e5379f3823e7a911f77629e6dbc579bfff00, now merged and published in rightkit-password-vault 0.3.7 and rightkit-vault-sync 0.2.0 (locked in both root Cargo.lock and web/wasm/Cargo.lock at Ward main @ 9a72746). -->

> **Integration Anchor (`§4.2`):** Deterministic Known-Answer Test (KAT) vectors (`KAT_SUITE_VERSION = 1`, zero FS/clock/OS-RNG deps) from **RightKit Lane F** (`96f5e5379`: `crates/rightkit-password-vault/src/kat.rs` and `crates/rightkit-vault-sync/src/kat.rs`) are merged and published in `rightkit-password-vault 0.3.7` and `rightkit-vault-sync 0.2.0` (locked in both root `Cargo.lock` and `web/wasm/Cargo.lock` at Ward `main @ 9a72746`) so both native Rust and `wasm32-unknown-unknown` execute identical verification via `verify_all()`. Vectors below were independently cross-checked with Python 3 (`cryptography`) and Node v26 OpenSSL; `KAT-09` fixed-nonce static digest vector remains a follow-up (`rightkit-vault-wasm 0.3.2` `session_tests::prf_seal_open_round_trip_and_refusals`).

| Vector ID | Construction Covered | Deterministic Inputs (Synthetic) | Expected Output / Digest Anchor | Native Rust Test | WASM (`wasm32`) Test | Source Commit |
|---|---|---|---|---|---|---|
| `KAT-01` | Argon2id v0x13 password stretching | `"correct horse battery staple"`, salt `0001..0f`, `KdfParams::minimum()` (`m=19456, t=2, p=1`) | `818259b6310026a8e0dbac5d2e6927abcfdb07b32258fac4f61b18b80f929085` | `rightkit_password_vault::kat::verify_all` | `rightkit_password_vault::kat::verify_all` (`0.3.7`) | `bogusyogi/rightkit@96f5e5379` |
| `KAT-02` | HKDF-SHA-256 Account Unlock Key (AUK) | Stretched `KAT-01`, Secret Key `1011..2f` (`RK1-208H4-...-QG`), `acct_0000...0001` | `74e3b2748398e1b56d5fe244c59c7edc4313f587449cd673111b0860e4cc41f2` | `rightkit_password_vault::kat::verify_all` | `rightkit_password_vault::kat::verify_all` (`0.3.7`) | `bogusyogi/rightkit@96f5e5379` |
| `KAT-03` | XChaCha20-Poly1305 format-1 `Aad` wraps & envelopes (`root-key`, `collection-key`, `collection-name`) | Fixed 32B keys (`3031..4f`, `5051..6f`), nonces `0102..18`/`1112..28`/`2122..38`, exact `Aad::encode()` | `root`: `d0ce8185...adc56409`; `col`: `b8194923...783b00e`; `name`: `3231963d...6a910e03` | `rightkit_password_vault::kat::verify_all` | `rightkit_password_vault::kat::verify_all` (`0.3.7`) | `bogusyogi/rightkit@96f5e5379` |
| `KAT-04` | XChaCha20-Poly1305 format-2 `RevAad` revision envelopes (`item-key`, `item-body`) + `Vault::open_from_bytes` | Fixed epoch/item keys (`5051..6f`, `7071..8f`), nonces `3132..48`/`4142..58`, `rev_0000...0001` | `item-key`: `8203b025...fe00a16e`; `item-body`: `3e1e5042...561a7b65` | `rightkit_password_vault::kat::verify_all` | `rightkit_password_vault::kat::verify_all` (`0.3.7`) | `bogusyogi/rightkit@96f5e5379` |
| `KAT-05` | Attachment STREAM BE32 AAD & sealed payload | Key `9091..af`, prefix `b0b1..c2`, id `0011..ff`, `b"ward-kat-attachment-payload"` | `sealed`: `9fd9b067...78301cd8`; `sealed_sha256`: `99754d792b29c048ec3045d73e9c47444ddacbea66056476e336a3ebd19050a8` | `rightkit_password_vault::kat::verify_all` | `rightkit_password_vault::kat::verify_all` (`0.3.7`) | `bogusyogi/rightkit@96f5e5379` |
| `KAT-06` | Sync `KeyWrap` (X25519 + HKDF + XChaCha20-Poly1305 + Ed25519) + `CollectionMetaEnvelope` | Seeds `0x01..0x04`, `key_id` `b882f1d8787a6b30`, eph pub `50a61409...20495d` | `wrap`: `578077be...893d1cf`; `meta`: `15ad44bf...1ea35f2`; `sig`: `6502728c...c456e707` | `rightkit_vault_sync::kat::verify_all` | `rightkit_vault_sync::kat::verify_all` (`0.2.0`) | `bogusyogi/rightkit@96f5e5379` |
| `KAT-07` | Enrollment bundle transcript hash & 200B sealed bundle (`enroll.rs`) | `slot_kat_01`, nonces `[0xaa;16]`/`[0xbb;16]`, seq `2`, gen `3` | `transcript_hash`: `70e01070...2f8d9f60c`; `bundle`: `f5b2d6e6...3e6d5c003` | `rightkit_vault_sync::kat::verify_all` | `rightkit_vault_sync::kat::verify_all` (`0.2.0`) | `bogusyogi/rightkit@96f5e5379` |
| `KAT-08` | Recovery lookup ID, Ed25519 seed/verifier, and deterministic proof signature | `RPR1-0123-...-WXYZ`, `acct_0000...0001`, challenge `"ward-kat-recovery-challenge-1"` | `lookup`: `abb5db7e...7d911ab`; `verifier`: `6994ed71...1193bd0`; `sig`: `e9639d45...3b3ba8e08` | `rightkit_password_vault::kat` + `rightkit_vault_sync::kat` | Same (`0.3.7` / `0.2.0`) | `bogusyogi/rightkit@96f5e5379` |
| `KAT-09` | WebAuthn PRF wrap (`prf.rs` `vault` and `canary` envelopes) | Synthetic 32B PRF output, salt, context JSON | Round-trip & refusal verified in `session_tests::prf_seal_open_round_trip_and_refusals` (`rightkit-vault-wasm 0.3.2`); fixed-nonce static digest vector pending follow-up | `rightkit_vault_wasm::session_tests` | Pending WASM Gate build | `bogusyogi/rightkit@6728779e3` |

<!-- KAT-ANCHOR-END -->

---

## 5. Four Mandatory Pre-Freeze Specialist Decisions (Yes / No Required)

Per `docs/WARD-FINAL-SHAPE.md` §6, **Ward will not freeze its shipping storage or key format until the outside cryptography specialist records an explicit Yes/No decision with rationale on each of the four items below.** Because Ward is pre-launch with zero legacy customer vaults, any approved change can be adopted cleanly before format freeze with no migration debt.

### Decision 1: Password Unicode Normalization Policy Across Entry and Export/Restore

* **Question:** Should Ward normalize master passwords and sealed-export passphrases to a canonical Unicode normalization form before Argon2id hashing across all native, mobile, CLI, web, and export/restore entry points?
* **Current source behavior:** Raw UTF-8 bytes are passed directly to Argon2id with no Unicode normalization (`rightkit-password-vault 0.3.7` `keys.rs:390-391`; `rightkit-vault-import 0.2.1` `export.rs`).
* **Options & tradeoffs:**
  * **Option A — No normalization (raw UTF-8 bytes):** Simplest implementation; zero risk of silently collapsing distinct code-point sequences. *Tradeoff:* Users with non-ASCII passwords (accented Latin, Korean Hangul, macOS NFD vs. Windows/Web/iOS NFC keyboard input) can be locked out across devices or fail to open their own sealed backup on another OS when visually identical characters serialize to different byte sequences.
  * **Option B — Unicode NFC normalization (Canonical Composition):** Ensures visually identical canonically equivalent inputs (e.g., `é` as `U+00E9` vs. `e` + `U+0301`) produce identical bytes across macOS, Windows, iOS, and browsers while preserving compatibility distinctions (superscripts, ligatures, width variants). Small, well-audited dependency (`unicode-normalization` in Rust, built-in `String.prototype.normalize("NFC")` in JS/Swift/Kotlin, or performed centrally in Rust/WASM). *Tradeoff:* Slight code/table footprint; must be enforced strictly at the Rust/WASM core boundary so no surface diverges.
  * **Option C — Unicode NFKC normalization (Compatibility Composition):** Matches older PRECIS/SASLprep advice. *Tradeoff:* Silently collapses distinct symbols (e.g., `²` -> `2`, `ﬁ` -> `fi`, full-width characters), subtly reducing entropy and surprising users who intentionally enter compatibility characters.
* **Ward's recommended choice:** **YES — Adopt Unicode NFC normalization (Option B)** inside the shared Rust/WASM cryptographic boundary (`rightkit-password-vault` and `rightkit-vault-import`) for both vault unlock/create/change-password and sealed export/restore, while rejecting invalid UTF-8 and never applying NFKC. Confirm with the specialist whether any additional PRECIS/whitespace rule should or should not be applied (Ward's preference: preserve spaces verbatim; NFC only).

### Decision 2: Standardized Hybrid Wrapping Profile for Transferable Keys

* **Question:** Should Ward replace its bespoke X25519 + HKDF-SHA-256 + XChaCha20-Poly1305 wrapping constructions (`keydist.rs` collection key wraps, `enroll.rs` enrollment bundles, `seal.rs` workload shares) with a standardized hybrid (classical + post-quantum) or RFC 9180 HPKE wrapping profile before format freeze?
* **Current source behavior:** Three separate modules construct ephemeral X25519 + HKDF-SHA-256 + XChaCha20-Poly1305 wraps with custom transcript hashes (`keydist.rs:179-272`, `enroll.rs:7-37`, `rightkit-vault-workload` `seal.rs:1-51`). None provides post-quantum (ML-KEM) confidentiality against harvest-now-decrypt-later adversaries targeting synced `v2_log` key wraps or pairing bundles.
* **Options & tradeoffs:**
  * **Option A — Keep current X25519 + HKDF-SHA-256 + XChaCha20-Poly1305 wraps:** Minimal binary size, fast on native and WASM, zero new dependencies. *Tradeoff:* Vulnerable to future quantum decryption of archived synced key wraps and enrollment bundles; maintains three subtly different bespoke wrap constructions instead of one vetted standard.
  * **Option B — Adopt RFC 9180 HPKE with a PQ-hybrid KEM (X25519 + ML-KEM-768, e.g., X-Wing / IETF `draft-ietf-hpke-pq`) + AEAD, versioned by suite ID:** Directly protects long-lived synced collection wraps and enrollment bundles against harvest-now-decrypt-later attacks; unifies key wrapping under one standard construction with explicit suite agility. *Tradeoff:* Larger public keys (~1.2 KiB) and ciphertexts (~1.1 KiB) in `v2_roster` and `v2_log`; requires vetting Rust + WASM crate maturity (`ml-kem`, `hpke`, or `x-wing`) and ensuring zero custom combiner mistakes.
  * **Option C — Adopt RFC 9180 HPKE Base/Auth with DHKEM(X25519) + HKDF-SHA-256 + ChaCha20Poly1305 and explicit suite-ID agility now, deferring ML-KEM-768 until IETF HPKE-PQ RFC finalizes:** Eliminates bespoke wrapping immediately with mature audited crates and tiny payloads, while baking suite agility into the wire format. *Tradeoff:* Does not protect v1 archived ciphertexts from harvest-now-decrypt-later until a future suite-2 rotation.
* **Ward's recommended choice:** **YES — Standardize wrapping with explicit suite versioning before format freeze**, recommending **Option B (HPKE + X25519/ML-KEM-768 hybrid)** *if* the specialist endorses a vetted, pure-Rust + WASM-compatible crate pair available today; otherwise **Option C (RFC 9180 HPKE DHKEM(X25519) with mandatory suite-ID envelope framing)** so Ward ships zero bespoke crypto and never locks into an unratified draft.

### Decision 3: Binding Full Attachment Identity and Context to Each Encrypted STREAM Chunk's AAD

* **Question:** Should Ward extend the per-chunk AAD of encrypted attachment STREAM chunks beyond `FORMAT || "\0" || attachment_id` to explicitly bind the owning vault/account, collection, item, and (optionally) revision identity?
* **Current source behavior:** `rightkit-password-vault 0.3.7` `attachment.rs:231-233` computes `AAD = "rightkit-password-vault/attachment/1\0" || attachment_id`. Binding to the owning account/collection/item is indirect (the random 256-bit attachment key lives inside the sealed item body).
* **Options & tradeoffs:**
  * **Option A — Keep `FORMAT || "\0" || attachment_id`:** Allows an attachment's ciphertext in R2 (`<app>/<account_id>/v2-files/<id>`) to remain valid unchanged across edits to the parent item's metadata/revisions, or if an item is moved between collections, without re-uploading up to 50 MiB. *Tradeoff:* Relies solely on key secrecy and outer item-body authentication to prevent cross-item/cross-collection/cross-account blob transplantation if an attachment secret JSON is ever copied or re-referenced.
  * **Option B — Bind full `(account_id, collection_id, item_id, revision_id, attachment_id)` using length-prefixed encoding in every chunk's AAD:** Strongest cryptographic context binding; makes any ciphertext transplantation across accounts, collections, items, or even revisions fail chunk authentication. *Tradeoff:* Any edit to an item (e.g., changing a title or tag, creating a new `revision_id`) or moving an item to another collection forces re-encrypting and re-uploading every attached file (up to 20 × 50 MiB).
  * **Option C — Bind `(account_id, collection_id, item_id, attachment_id)` (omitting `revision_id`, or binding `originating_revision_id` once at attachment creation):** Cryptographically prevents cross-account, cross-collection, and cross-item transplantation while avoiding re-encrypting a 50 MiB attachment on ordinary item metadata edits (only requiring re-encryption if moved across collections or items).
* **Ward's recommended choice:** **YES — Bind full attachment ownership context into every STREAM chunk's AAD using length-prefixed encoding**, recommending **Option C (`account_id`, `collection_id`, `item_id`, `attachment_id`, plus optional `created_revision_id` immutable after creation)** unless the specialist prefers **Option B** (full `revision_id` binding with re-seal on edit). Ask the specialist to confirm the exact tuple before freeze.

### Decision 4: Versioned Item Payload Padding Bucket Policy and Quota/Traffic Impact

* **Question:** Should Ward adopt a coarse, versioned plaintext padding bucket scheme for serialized item bodies before encryption to reduce length-based metadata leakage on the sync server (`v2_log.size_bytes`) and local SQLite rows?
* **Current source behavior:** Serialized JSON item bodies are encrypted directly without padding (`vault.rs:2148, 2245`). The sync server stores exact ciphertext length in `v2_log.size_bytes`, allowing an observer to distinguish short logins from large notes, cards, or items with many custom fields/TOTP seeds.
* **Options & tradeoffs:**
  * **Option A — No padding:** Zero storage/bandwidth overhead; simplest serialization. *Tradeoff:* Plaintext JSON length is exposed to ~1-byte granularity via `v2_log.size_bytes` and `vault_revisions.envelope` sizes, leaking item type and edit deltas (e.g., adding a TOTP seed or passkey record).
  * **Option B — Coarse, versioned padding buckets (e.g., 1-byte version tag + 4-byte length + plaintext + zero padding to bucket sizes: 512 B, 1 KiB, 2 KiB, 4 KiB, 8 KiB, 16 KiB, 32 KiB, 64 KiB, 128 KiB, 256 KiB, or Padmé-style ≤12% overhead above a 512 B/1 KiB floor):** Hides fine-grained field additions and merges most logins/notes/cards/passkeys into shared 1 KiB or 2 KiB buckets; bounded, predictable overhead. *Tradeoff:* Increases D1 row sizes and sync traffic (for a 1,000-item vault averaging ~350 B plaintext, a 1 KiB floor adds ~650 KiB total — well within Cloudflare D1's free 5 GB storage and `DEFAULT_LOG_QUOTA_BYTES = 50 MiB`, though heavy edit histories amplify the factor); never hides item counts, sync timing, or multi-megabyte attachments (which Ward explicitly does not promise to hide).
  * **Option C — Fixed-size large blocks (e.g., 16 KiB for every item):** Strongest uniform sizing. *Tradeoff:* Severe storage/bandwidth blowup (30–40× on typical logins), threatening mobile memory budgets and Cloudflare free-tier limits.
* **Ward's recommended choice:** **YES — Adopt Option B (coarse, versioned padding buckets with a 1 KiB floor and Padmé or power-of-two steps up to `MAX_SYNCED_BODY_BYTES = 250 KiB`)**, explicitly versioning the padded envelope so bucket curves can evolve cleanly, and measuring exact D1/SQLite storage and sync bandwidth impact on synthetic 1k and 10k vaults before format freeze.

---

## 6. Additional Specialist Review Questions

These are open technical questions raised from source inspection (not confirmed defects):

1. **Unauthenticated KDF parameters (`keys.rs`, `vault.rs`):** `kdf` (`memory_kib`, `iterations`, `lanes`) and `salt` are read from the vault file and are not included in `root_aad`. Lowering `kdf` in the file does not by itself weaken a password unlock: the derived key then differs from the one that wrapped the root key, so the unlock fails. Device (biometric) unlock never uses `kdf`, so a tampered file opens normally that way, and the next `change_password` derives the new wrapping key with the lowered settings. Confirm that binding `(kdf, salt)` into the authenticated data, checked on every unlock path, closes this before freeze (contract C5 requires it).
2. **Minimum password rule (`vault.rs:2387-2392`):** Enforces only `password.chars().count() >= 8`. Given the mandatory 256-bit Secret Key, confirm whether an 8-character floor (plus UI strength guidance) is sufficient or should be raised (e.g., 10–12 chars) alongside NFC normalization.
3. **Legacy Format 1 reader retirement (`vault.rs:718-767`; `selected_read.rs:257-260`):** `WARD-FINAL-SHAPE.md` §2A specifies zero customer legacy vaults exist and obsolete on-device format readers should be removed before pre-launch freeze. Confirm removing format 1 (`Aad` counter-bound revisions) from the shipping path while keeping explicit external importers and portable backups.
4. **Recovery code minimum entropy (`recovery.rs:29-31`):** Generated codes have 32 symbols (160 bits); the parser accepts down to 26 symbols (130 bits). Confirm whether the parser floor should be raised to 32 symbols (160 bits) before freeze.
5. **Recovery device Root Key coupling (`recovery_device.rs:64-100`):** Recovery device seeds derive from `code || root_key`. Confirm the security properties and verify that any future root-key rotation (`vault/rotation.rs`) atomically revokes and replaces all recovery devices and `.device` records.
6. **Random 192-bit XChaCha20 nonces:** Every XChaCha20-Poly1305 encryption draws a fresh 192-bit OS random nonce (`keys.rs:316-317`, `keydist.rs`, `enroll.rs`, `seal.rs`). Confirm that standard 192-bit CSPRNG nonces are acceptable without an additional nonce-reuse state counter.
7. **Memory zeroization beyond `Key` / `SecretString`:** Keys use `Zeroizing` and `Drop` (`secret.rs:10`, `attachment.rs:60-64`, `rightkit-vault-provider-ffi` `rkvp_buffer_free`). Plaintext copies briefly allocated inside `serde_json` or platform WebView/OS clipboard APIs have not been formally audited.
8. **Pre-rename domain literals:** Confirm whether pre-rename ASCII domain strings (`rightpass-recovery/1`, `rightpass-web/enroll-transcript/1`, `rightpass-web/prf-wrap/1`, `rightpass-workload/share/1`, `AGENT_COLLECTION`) should be renamed to `ward-*` / `rightkit-*` as part of the pre-freeze format cut (breaking nothing because there are zero customer vaults).
9. **Sync backup drill comment discrepancy:** `rightkit-vault-sync 0.2.0` `src/driver/backup.rs:9` states `vault.backup.drill` "writes nothing", whereas `driver/backup.rs` (`drilled` -> `save_record`) updates `last_drill_at` in the local backup record file. Flagged for RightKit cleanup.

---

## 7. Published RightKit Vault Package Inventory (Baseline `9a72746`, pins re-read at `9a39ad9`)

| Crate / Package | Version | Role & Cryptographic Boundary |
|---|---|---|
| `rightkit-password-vault` | `0.3.7` | Master KDF, key hierarchy, format 2 revisions, SQLite per-revision record store (`vault/record_store.rs`, sole default storage backend; `WARD_DEV_NATIVE_RECORD_STORE` removed), encrypted SQLCipher chooser index (`vault/chooser_index.rs`), bounded selected reads (`vault/selected_read.rs`), STREAM attachments (`attachment.rs`), OS device unlock (`device.rs`), unified reveal refusal (`revealable.rs`), HOTP/TOTP, `kat.rs`. |
| `rightkit-vault-engine` | `0.5.1` | Engine sidecar assembly (feature `assembly` enables native SQLite record store as the sole default), local broker/window/sibling services, import/health/passkey/SSH integration. |
| `rightkit-vault-sync` | `0.2.1` | `rightkit-sync-v2/1` client, signed roster/log/checkpoints, collection key distribution, pairing enrollment bundle, recovery code & recovery device derivation, backup/restore driver, `kat.rs`. |
| `rightkit-vault-provider` | `0.1.3` | Safe-Rust (`#![forbid(unsafe_code)]`) platform provider core: opens vault with host-released 32-byte Root Key, exact-origin/alias login matching, Android/Apple caller & `assetlinks.json` validation (`caller.rs`), passkey ceremony dispatch. |
| `rightkit-vault-provider-ffi` | `0.3.1` | C ABI version **6** (`rkvp_*`) over `rightkit-vault-provider` and `rightkit-vault-sync` for Apple targets; zeroes output buffers in `rkvp_buffer_free`, catches panics at FFI boundary, caps inputs at 1 MiB. |
| `rightkit-vault-wasm` | `0.4.0` | WebAssembly vault core for browser client: vault unlock/edit, sync v2 client, pairing, recovery, WebAuthn PRF root-key wrapping (`prf.rs`), device-key sealing (`crypt.rs`). |
| `@rightkit/vault-web` | `0.6.2` | Web vault TypeScript controller over `rightkit-vault-wasm 0.4.0` (no-key account plane + opt-in local WASM vault plane). |
| `rightkit-passkeys` | `0.2.6` | Platform-neutral ES256 P-256 passkey authenticator core + Windows 11 `IPluginAuthenticator` plugin ceremony logic. |
| `rightkit-vault-native-host` | `0.2.0` | Browser native-messaging host: 64 KiB frame cap (`frame.rs`), fail-closed manifest caller allowlist (`identity.rs`), 6-method protocol (`hello`, `status`, `matches`, `lockdown`, `fill`, `capture`), release-signer verified upstream broker connection. |
| `rightkit-vault-import` | `0.2.1` | External password manager importers (1Password, Bitwarden including encrypted JSON PBKDF2/Argon2id + AES-256-CBC + HMAC-SHA256, NordPass, KeePass/KDBX, Chrome/Firefox/Apple, FIDO CXF) and `rightkit-vault-export/1` sealed export. |
| `rightkit-vault-health` | `0.2.0` | Local strength/reuse/age/2FA analysis; opt-in breach check sending only first 5 hex chars of password SHA-1 (`DisabledBreachChecker` disables network by default). |
| `rightkit-vault-cli`, `rightkit-vault-mcp`, `rightkit-vault-agent`, `rightkit-vault-connectors`, `rightkit-vault-ssh`, `rightkit-vault-workload` | `0.2.1` / `0.3.0` / `0.2.1` / `0.2.0` / `0.2.0` / `0.1.2` | Non-disclosing 4-verb CLI (`status`, `lock`, `generate`, `completions`), typed agent/MCP grants & receipts (600 s approval expiry, no raw credential read), signature-only SSH agent, and unattended workload broker (all agent/SSH/workload features parked for v1). |
| `rightkit-vault-sync-server` & `rightkit-vault-sync-worker` | `0.2.0` (RightKit `c429d754`, via `@rightkit/cloudflare-workers 0.1.0`) | Portable Rust `rightkit-sync-v2/1` server (`MemorySyncStore`, `SqliteSyncStore`, native `selfhost` HTTP binary) and Cloudflare Workers Rust WASM host (`worker 0.10.0`, D1 `DB_0` + R2 `BLOBS`, WebCrypto Ed25519 with pure-Rust `check_strict_ed25519_inputs` pre-check, migrations `0001..0007.sql` in `crates/rightkit-vault-sync-worker/migrations/`). |
| `RightKitSwift` | `0.17.0` | SwiftPM package locked at `56a5df599cf1b445a4626ac4d93137370e7edc1d`, providing `RightKitVaultProvider`, `RightKitVaultProviderFFI`, `RightKitCredentials` (Keychain/Secure Enclave), `RightKitStore` (App Group), and `RightKitEngineClient`. |
