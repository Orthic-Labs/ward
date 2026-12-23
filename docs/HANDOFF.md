# RightPass: where it stands

Updated 2026-12-23. Plan: `docs/plans/2026-12-22-completion/PLAN.md`.

- **App:** 0.1.1 is signed and installed on the Mac and the Dell (commit 8d34bcc). `main` is 0.1.2, which so far changes only the
  tester and documents. Nothing is released: a release needs Adrian's approval.
- **Logic:** a review on 22 December found logic still in this repository (`docs/reviews/2026-12-22-app-boundary.md`). Branch
  `rightpass/logic-out`, here and in RightKit, moves it into the packages. Not on `main` yet: the packages must pass CI and
  be published first.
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

- **Contrast:** the "New item" button measured 2.17:1 and faint text 3.62:1. The fix is on `rightpass/logic-out`, not built yet.
- **Not checked:** the Security and Browsers sections of Settings, for names and keyboard use.

## Needs a person or a device

- **Cryptography:** an independent specialist's review. The pack is `docs/security-review`.
- **Devices:** iPhone, Android phone, a security key, and Windows 11 passkeys with a signed MSIX.
- **Accounts:** Chrome Web Store, Firefox Add-ons, Google Play.
- **Adrian's decisions:** the licence; the security contact; the approver for advisory RUSTSEC-2024-0429; Apple bundle ids and the
  minimum macOS version; Android defaults and trusted browsers; the Linux signing identity; whether releases go to GitHub
  or stay on R2 while the repository is public.
- **Accessibility:** a pass with VoiceOver and Narrator by a person.
