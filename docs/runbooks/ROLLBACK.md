# Rollback

Status: drafted from source on 2026-12-22. Sections 1 and 6 were run on the Mac on 2026-12-23 with synthetic data; the
rest has not been run. Steps that need a person or a device are marked blocked until they are run.
Use synthetic data until `rightpass-dev` is qualified and the owner approves otherwise. Citations were checked against
source in a second pass on 2026-12-22; `RK` is the RightKit tree (`crates/`, published from commit `707dee49b`), read with uncommitted changes.

## Principle

Before anything is changed, take a sealed backup and run the restore drill (`RESTORE-DRILL.md`). Never delete the vault
file, the `.device` record, the attachment folder or a backup to make a rollback work. Every rollback step below is one the
owner approves.

## What the source says about each kind of rollback

### 1. Vault file format

* This build writes `rightkit-password-vault/2` (`RK/rightkit-password-vault/src/vault.rs:63`). It still reads format 1
  and migrates it on open (`vault.rs:664`, `migrate`).
* **Pass, 2026-12-23, Mac.** 0.1.1 to the 0.1.0 vault library and back, on one five-item vault with sync on: each build
  opened it, showed all five items and saved an edit; the last build held every version. Both used the tester identity
  (`rightkit-password-vault` 0.3.3 and 0.3.2). A build older than 0.1.0 is not tested.
* Items sealed by an older build bind the revision counter and are re-sealed when next saved or exported
  (`RK/rightkit-password-vault/src/keys.rs:19-32`). A downgrade after such a save may not open them. Check before downgrading.

### 2. Device unlock record

* The record `<vault>.device` has its own format string, `rightkit-password-vault/device/1`. A record of another version is
  not used and is not deleted (`RK/rightkit-password-vault/src/device.rs:203`; `keys.rs:40-41`).
* Deleting or losing the record only removes the Touch ID or Windows Hello shortcut. The password with the Secret Key
  still unlocks (`keys.rs:52-54`).
* A future change that replaces the account root key must delete every device record (`keys.rs:53-54`). Rollback across such a
  change therefore needs the record removed. The owner approves that removal.

### 3. Sync server

* Devices pin the highest checkpoint they have seen and refuse a server that shows less (rollback) or something different at the
  same position (fork) (`RK/rightkit-vault-sync/src/checkpoint.rs:1-12`; `error.rs:66-69`).
* Restoring an older server snapshot therefore produces `Rollback` or `Fork` on devices that pinned a newer checkpoint. This is
  the intended outcome. Do not work around it. The owner decides between accepting a new epoch and restoring from a backup.
* Recovery state: the `generation` only goes up, and a damaged state file is refused, never reset
  (`RK/rightkit-vault-sync/src/driver/recovery.rs:26-27`). The state file is `<vault file>.recovery` (`driver/recovery.rs:19`).

### 4. Restore from backup

* `vault.backup.restore` writes into an empty vault slot only. If a vault exists it refuses with `vault_exists`
  (`RK/rightkit-vault-sync/src/driver/recovery.rs:856-862`).
* Moving the current vault aside to allow a restore is a manual step. It needs the owner's approval, and the moved files are
  kept, not deleted.
* After a restore, sync is off and the old sync state is renamed, not read (`driver/recovery.rs`, doc comment of `restore`).
  The device must rejoin the account as a new device if sync is wanted again. Confirm this with the owner first.

### 5. Workload credentials and revocation lists

* A revocation list has a sequence number, and a list with a lower sequence counts as not answering
  (`docs/WORKLOAD_BROKER.md`, "Online"). Rolling the list back is not accepted.
* On the first revoked or expired answer the broker deletes its shares, locks its vault and removes its files
  (`RK/rightkit-vault-workload/src/broker/mod.rs:559-580`; the one-time path is `wipe_once` at `:602`). A rollback of the broker's
  own state does not bring those shares back; the owner enrols the machine again.
* A credential expires at its `expires_at`, at most 90 days after signing (`RK/rightkit-vault-workload/src/credential.rs:35`).
  A rollback of the machine's clock is limited to 300 seconds of skew (`credential.rs:41`).

### 6. App build

* **Pass, 2026-12-23, Mac.** `right-release install-app` replaced the signed 0.1.1 with the signed 0.1.0 and then 0.1.1
  again; macOS accepted each. The updater itself never offers an older version. Windows: not run, there is no signed
  0.1.0 for it.
* The release contract for updates, signing and installers is in RightKit (`@rightkit/release`). Nothing here changes it.

## Steps

1. Freeze: stop the app and the workload broker on the affected machine. Do not start a sync.
2. Back up: `vault.backup.run` (if the vault opens). If it does not open, copy the vault file, the `.device` record, the
   attachment folder and the `<vault file>.recovery` state as they are, into a new folder. Do not overwrite anything.
3. Record: write the app version, the vault file's `format` value (`rightkit-password-vault/2` or `/1`), the backup file name and its size.
4. Drill: run `vault.backup.drill` on the backup (`RESTORE-DRILL.md`, step 4). Expected: the same counts, and only the backup
   record file written (`driver/backup.rs:386-389`; the header comment at `driver/backup.rs:9` says otherwise and is wrong).
5. Decide: the owner chooses one of: (a) keep the newer build and fix forward; (b) downgrade the build, which is **blocked**
   until section 1 is tested; (c) restore from backup into a new profile, which needs the manual step in section 4.
6. Apply the chosen option. Confirm with the owner before each file is moved.
7. Verify: unlock with the password and the Secret Key. Check the item count and the attachment count against the backup.
8. Sync: keep it off until the owner has checked the state in section 3.
9. Record each step as pass, fail, blocked or not run, with ACTUAL and EXPECTED and the decisive output line. Do not record
   secrets, the Secret Key kit or item contents.

## Not covered

* Signing-key compromise and user notification. No runbook for it exists in this repository. The owner must supply one.
* Rollback on Windows, Android and the web vault: their code paths were not read in this pass.
* Any rollback on the Dell.
