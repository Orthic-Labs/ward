# Restore drill

Status: run in the tester window with 10,000 synthetic items, on the Mac (2026-12-22) and the Dell (2026-12-23): backup
written, backup check read 10,000 items, wrong password refused, restore into an empty profile brought back 10,000. Not
run with attachments, and the write check under "Results to report" was not made. Use
synthetic data only and a disposable profile until `rightpass-dev` is qualified and the owner approves otherwise.
Citations were checked against source on 2026-12-22 (second pass). `RK` is the RightKit tree (`crates/`, published from commit `707dee49b`), and
`APP` is this repository; the RightKit tree was read with uncommitted changes, so pin a commit before running the drill.

## Automated native engine journey (J-008)

The 10,000-item results above predate this exact journey and did not cover attachments, a loader refusal or restart
with byte-exact attachment readback. The current J-008 candidate has not run: Gate could not build the exact tester
with the staged package pins. A blocked run is not a restore result.

Build `rightpass-dev` and `qa-go` through Gate for the same clean commit. Use the Gate-held `qa-journeys` and
`gate stored . --commit SHA --to build --workspace qa-go` for its report. Arm only `J-008`:
`RIGHTPASS_QA_JOURNEYS=1 qa-journeys run --commit SHA --stored stored.json --out NEWDIR --id J-008`.
It resolves and rehashes the tester executable from Gate for the checkout's commit; caller-supplied binary and profile
paths do not select an engine. The test starts synthetic source and target profiles, saves one login with a known
attachment, reads the complete and deliberately incomplete sealed backup, checks wrong-password/corrupt-archive
refusals, restores into the empty target, refuses an overwrite, and checks the restored login and byte-exact attachment
after process restart. This does not qualify production packaging, an actual failed disk/network, or a hardware passkey.
Do not manually substitute an installed app, a daily profile, or a daily backup.

## What the source provides

The methods are in the RightKit sync crate, module `driver` (`RK/rightkit-vault-sync/src/driver/`). The app's engine mounts
that host (`APP/crates/engine/src/lib.rs:213`; the import is at line 32).

| Method | Parameters | What it does | Source |
|---|---|---|---|
| `vault.backup.configure` | `folder`, `every_hours?`, `keep?` | Sets where backups go and how often. An empty or absent folder turns it off. | `RK/rightkit-vault-sync/src/driver/backup.rs:1-30` |
| `vault.backup.status` | none | Reports `configured`, `last_at`, `last_error`, `last_drill_at`, `due`. | `driver/backup.rs:1-30` |
| `vault.backup.run` | none | Makes a backup while unlocked and due; reads it back and opens it with the vault's key before removing an older one. Returns `file`, `items`, `attachments`, `attachments_missing`. | `driver/backup.rs:1-30, 218` |
| `vault.backup.export` | `path`, `overwrite?` | Writes one `.rkbackup` file. Returns `path`, `bytes`, `account`, `created_at`. | `RK/rightkit-vault-sync/src/driver/recovery.rs:9` (method list); export at `driver/recovery.rs:696` |
| `vault.backup.drill` | `path`, `password`, `secret_key_kit` | Opens the backup in memory, checks it, returns the same counts, and records `last_drill_at`. The only write is the backup record file next to the vault file (the vault path with its extension replaced by `rkpv.backup`). No vault, key or backup file is written. | `driver/recovery.rs:836-840` (`drill`); `driver/backup.rs:81-83` (record path); `driver/backup.rs:386-389` (`drilled`, calls `save_record`); `driver/backup.rs:126-134` (`save_record` and its JSON) |
| `vault.backup.restore` | `path`, `password`, `secret_key_kit` | Restores into an empty vault slot only. Returns `restored`, `account`, `generation`, `unlocked: false`, `old_sync_state`. | `driver/recovery.rs:856-900` |

Source conflict to know about: the header of `driver/backup.rs:9` describes the drill as "a full restore in memory that writes
nothing". The code path writes the record file (`driver/backup.rs:386-389`). This runbook follows the code, and step 4 expects
that one write. The RightKit owner should correct the header; this runbook does not change RightKit.

Backup folder contents: `rkbackup-<account tag>-<unix seconds>.rkbackup` and `rkbackup-<account tag>-files/` (sealed attachments).
Only files with these exact names are removed by the backup code. Sealed attachments are never removed (`driver/backup.rs:12-17, 33, 252, 262`).

Refusals the drill and the restore report: a wrong password or Secret Key, or an altered file, writes nothing
(`driver/recovery.rs:849-856`); a restore into a device that already has a vault is refused with `vault_exists`
(`driver/recovery.rs:856-862`).

The app's CLI contract, `rightpass-engine contract --json`, is built from the table at `APP/crates/engine/src/lib.rs:63-127`
(usage at `lib.rs:4-6`). That table does not list the `vault.backup.*` names: they are window-only methods of the sync
driver (`RK/rightkit-vault-sync/src/driver/mod.rs:93-113`, dispatched at `driver/recovery.rs:330-335`). Before running this
drill, confirm the names in the app's own window or in the `doctor` output (`lib.rs:69` describes its method list). If the
names are not visible there, record the drill as blocked; do not run it from the CLI contract.

## Preconditions

1. A disposable scratch folder for the app data, separate from any real vault. The data root is chosen by the app's mode
   (`APP/crates/protocol/src/lib.rs`, one private data root shared by shell and engine). Confirm the setting before use.
2. Synthetic data only: create the items and attachments in step 1 by hand. Use no real credential.
3. The Secret Key kit comes from the scratch vault's Emergency Kit view. It must never be pasted into a log, a report, a
   shell history or a file outside the scratch folder.
4. The owner has approved the drill on the named machine. The drill itself touches no external service unless sync is configured.

## Steps

1. Create a scratch vault. Add three synthetic logins, one note, one card and one attachment of a few kilobytes.
   Record the expected counts: items 5, attachments 1.
2. Set the backup folder: `vault.backup.configure {folder: <scratch folder>, every_hours: 24, keep: 2}`.
3. Run `vault.backup.run`. Expected: `items` 5, `attachments` 1, `attachments_missing` 0, and one `.rkbackup` file in the folder.
4. Run `vault.backup.drill {path, password, secret_key_kit}` on that file. Expected: the same counts, and no file or folder
   created or changed in the backup folder. Compare that folder's listing before and after. The record file next to the
   vault file is expected to change (`last_drill_at` is set); it is not in the backup folder. Record its before and after state.
5. Negative checks, each on a copy of the backup:
   a. wrong password: expected a refusal and no new vault;
   b. wrong Secret Key kit: expected a refusal and no new vault;
   c. one byte changed in the `.rkbackup` file: expected a refusal and no new vault;
   d. one attachment file removed from the `-files` folder: the source reports `attachments_missing`, but no expected result is
      set in source for this case. Record the actual result and the owner decides whether it is a pass.
6. On a second, empty scratch profile, run `vault.backup.restore {path, password, secret_key_kit}`. Expected:
   `restored: true`, `unlocked: false`, `old_sync_state` null when no sync state existed.
7. Unlock with the password. Expected: the 5 items and 1 attachment are present, and the attachment opens to the same bytes.
8. Run `vault.backup.restore` a second time on the same profile. Expected: refusal `vault_exists`, and no change.
9. Check sync state: if sync was configured on the source, confirm it is off after the restore (`driver/recovery.rs` doc: the old
   sync state is renamed, not read).
10. Record each step as pass, fail, blocked or not run, with ACTUAL and EXPECTED and the decisive output line. Do not record
    the password, the Secret Key kit, or the contents of any item.
11. Remove the scratch folders after the evidence is saved. Removal of anything outside the scratch folder needs the owner's approval.

## Results to report

* Each step: pass, fail, blocked or not run, with ACTUAL and EXPECTED.
* The backup file's size and the number of files in the backup folder before and after the drill.
* Whether any step wrote a file during the drill. The drill's only expected write is the backup record file named above
  (`last_drill_at`). Any other write during `vault.backup.drill`, including to the backup folder, the vault file or a key, is a fail.

## Not covered

* Restores on a device with Touch ID or Windows Hello (the device record is separate; see `ROLLBACK.md`).
* Restores from the sync server (the web recovery path has its own steps).
