# Ward: where it stands

Updated 2026-12-23. Scope: `docs/plans/2026-12-11-competitive/REGISTER.md`.

- **Name:** the app was RightPass until 25 December 2026. Its windows, program and file names still say so. The id `rightpass`
  stays in the bundle identifier, the vault and key services and the installed names: saved vaults and stored keys hang on it
  (`qa-e2e/crates/contracts/tests/installed_names.rs`).
- **App:** 0.1.1 is signed and installed on the Mac and the Dell (commit 8d34bcc). `main` is 0.1.2, which so far changes only the
  tester and documents. Nothing is released: a release needs Adrian's approval.
- **Logic:** the logic found in this repository on 22 and 23 December is now in the RightKit packages, on both `main`
  branches. This `main` does not build until those package versions are published; then refresh the lockfiles,
  `apple/Package.resolved` and the Gradle lock state, and run one gate build. Nothing moved has been compiled or tested yet.
- **Other parts:** on 22 December the Mac built and tested 13 of the 15 workspaces, before the logic moved. The phone apps, the
  Windows passkey provider, the web vault and the workload broker have never run on a real device, browser or machine.
- **Vault data:** use only synthetic/test entries until the crypto review is done.
  Adrian, 22 December 2026: "for rightpass, we can allow synthetic data since my live passwords shouldn't be exposted. as a very strict exception". It covers RightPass only; every other app tests with real data.

## Tested in the window, synthetic data

| Journey | Mac | Dell |
| --- | --- | --- |
| Create, lock, unlock | pass | pass |
| Import 10,000 logins, search, arrow keys | pass | pass |
| Clipboard clears after 30 seconds and on lock | not run | pass |
| Backup, backup check, restore, wrong password refused | pass | pass |
| Pair, sync both ways, settle a conflict, work offline, remove a device | pass | pass |
| Move back to the 0.1.0 vault library and forward again | pass | not run |
| Test secrets absent from the app's files and logs | pass | pass |
| Test secrets absent from the window's element tree, locked and unlocked (0.1.2) | pass | not run |
| Every control has a name, Tab reaches them, dialogs hold focus and Escape closes them (0.1.2, 11 screens) | pass | not run |
| Text contrast (0.1.2) | fail | not run |
| Signed app starts, runs its engine, closes | pass | pass |

- **Contrast:** the "New item" button measured 2.17:1 and faint text 3.62:1. The fix is on `main`, not built yet.
- **Not checked:** the Security and Browsers sections of Settings, for names and keyboard use.

## Needs a person or a device

- **Cryptography:** an independent specialist's review. The pack is `docs/security-review`.
- **Devices:** iPhone, Android phone, a security key, and Windows 11 passkeys with a signed MSIX.
- **Accounts:** Chrome Web Store, Firefox Add-ons, Google Play.
- **Adrian's decisions:** the security contact; the approver for advisory RUSTSEC-2024-0429; Apple bundle ids and the
  minimum macOS version; Android defaults and trusted browsers; the Linux signing identity; whether releases go to GitHub
  or stay on R2 while the repository is public.
- **Accessibility:** a pass with VoiceOver and Narrator by a person.
