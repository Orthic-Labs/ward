# RightPass qualification evidence, 25 December 2026

Evidence only. The product and shipping requirements are in the repository's canonical Final Shape document.

| Run | Source | What happened |
|---|---|---|
| Original Mac Go QA and refusal | [Original commit dc77cb8, retained on origin](https://github.com/bogusyogi/rightpass/commit/dc77cb807e819d8874bb8ca81250de144e0ed994) | Built the Go harness and runner and ran the actual Go harness safety test. J-001 and J-008 both refused before a native tester was launched. See the stored result, uncached excerpt and structured refusal. |
| Later app Go workload | [b9a79a7](https://github.com/bogusyogi/rightpass/commit/b9a79a7d18237558acee47e7f3612bed3ec1bc4c) | Cached repeat only. No app Cargo or Rust contract run, no create/restore journey. |
| Prior RightKit client | [95f8b707](https://github.com/bogusyogi/rightkit/commit/95f8b707a74ef1e143cd44f55aba0bb051dc3042) | Gate package checks compiled and ran on Mac; no installed signed device evidence. |
| Prior RightKit native sync | [3b7add1](https://github.com/bogusyogi/rightkit/commit/3b7add172cffc384543c4cdc8fdf5b49554ff683) | The library suite ran 45 tests. No live service, account admission or hosted adapter proof. |

## Retest of the app correction

App correction [da93852](https://github.com/bogusyogi/rightpass/commit/da9385296daff7e8f0130672095f697dbceedd61) adds a locked frontend build to the tester and updates the Rust CLI contract.

Canonical Mac Gate confirmed the requested workspaces and stopped before compile: `rightkit-crash =0.4.7` and `rightkit-qa-host =0.1.2` could not be fetched. Offline preflight also refused `rightkit-vault-wasm =0.3.0`. The isolated frozen frontend install independently refused the stale npm lock/config. This is not a frontend or native binary pass. No clean native tester, no first real J-008, and no signed install were obtained. A clean, exact dependency chain is needed, not an old `dist/` or registry pin substitution.

## Separate Chromium source diagnostic

Tested the [shared core at 2b3f3bf1](https://github.com/bogusyogi/rightkit/commit/2b3f3bf1d49774a6a83e851506fc52d79f29a81a)
and [app adoption at 97368a5](https://github.com/bogusyogi/rightpass/commit/97368a576ea534eeb9f8d6fd0d8df277a2ff4ed2)
in isolation on macOS with TypeScript 7.0.2 and Node 26.15.0. Core compiler targets and 257/257 tests passed; app typecheck,
packaged build and 14/14 static/package policy cases passed, including refusal of declarative injection and alarms.
The diagnostic compiled the exact reviewed core locally; it did not use a published 0.3.2 package or the release installer.
No Gate/browser/profile execution, runtime document-race proof, or frozen adoption lock was obtained. The previous tracked
extension lock and available registry version resolve 0.2.0; the adoption branch requires qualified 0.3.2 before lock refresh.

## Revision storage and chooser proof

Canonical Mac Gate ran `rightkit-password-vault` and `rightkit-vault-provider` at [2ec34829](https://github.com/bogusyogi/rightkit/commit/2ec34829c7a12392e763aedbb5b2a944b313b35e).
Vault: 167 + 7 tests. Provider: 73 tests. Named witnesses: an ordinary edit did not touch the other item's rows;
a selected read did not load an unrelated row; a stale writer lost; nominated candidates refused out-of-scope results;
the encrypted origin chooser found the exact login, refused an incorrect index key, and refused after the vault generation changed.
This is a native-library test, not macOS AutoFill, signed-device key custody, or app-side index adoption.

The app and consumers are not switched to the candidate by these receipts. Initial owner open, index construction,
and bulk operations still traverse the vault. A portable restore may still be required to move synthetic pre-v2
databases; the old experimental local schema does not gain a production compatibility commitment.

The combined [RightKit candidate 10bf76469](https://github.com/bogusyogi/rightkit/commit/10bf76469e8bc8cb10292cee3edd19eccb2e9699)
also passed canonical Mac Gate in all four named workspaces, including the 50 native sync tests and 257 extension tests.
See `rightkit-integrated-mac-gate.txt` for exact source, executed outcomes and named witnesses. Sync checks cover local
sealed-blob storage and recovery, not hosted sync admission or R2 parity.

## Follow-up to the handoff review

- The exact `rightpass-dev` and Rust CLI contract fixes are not executed or qualified. A clean canonical fetch at original main `e517943` reproduced missing `rightkit-crash =0.4.7` and `rightkit-qa-host =0.1.2`; those blockers predate the patches. `rightkit-vault-wasm =0.3.0` also blocked the candidate at offline preflight; the isolated frontend install rejected the frozen lock. The baseline fetch did not build the base or separately check its WASM pin.
- The Apple identity test was updated at `d595350` (one iOS host and two extension targets, with Tauri retaining the desktop ID). Run its `qa-checks` workspace as part of full app Gate after pin repair. Xcode project generation is not the Go test.
- See `rightpass-chromium-policy-97368a5.txt` for the actual 14-case static and packaged output. For 257 shared extension tests in canonical Gate, use `rightkit-integrated-mac-gate.txt`; the integrated commit carries the same gesture core tree. Neither receipt is a browser install or release lock pass.

## Integrated restore proof and registry preparation

The app includes J-009, a native-storage companion to J-008. It uses the same synthetic backup/restore, wrong-password/corruption, no-overwrite, restart and attachment checks, and independently requires SQLite at the fixed synthetic vault path after both creation and restore. The old J-008 remains runnable on the prior portable store. J-009 can't substitute for app wiring; it must fail if the candidate still defaults to a portable local store. This test is source-only until Gate can build a tester.

The exact-version direct-pin inventory covers RightPass `d73a16c90fefd81c4c5ce2a651e4201df3d0e9dd` and RightKit source `10bf76469e8bc8cb10292cee3edd19eccb2e9699`. It records public index availability on 25 December 2026, not private registry availability, transitive closure, download integrity, or an approved publish list. Of 48 direct Cargo/npm pins, 3 were indexed: `rightkit-sidecar@0.3.4`, `rightkit-vault-provider@0.1.0` and `@rightkit/legal-ui@0.4.2`. The existing published provider is not the candidate provider (`0.1.1` in source). App Swift wants `0.13.2` while the lock is at `0.11.0`; neither version spelling of the required tag was found. Check exact source and sealed artifacts before deriving app locks. Do not announce the 45 missing direct pins as one publish wave or silently substitute older versions.

Build and reconcile that closure against the integrated application source, then bring Adrian a single proposal with every registry, name, version, source commit and sealed artifact hash. Do not dispatch RightKit's hosted `publish.yml` as a harmless test: the exact workflow requires `main`, and the documented direct-promotion path may upload after green qualification. Use only the supported no-publish path for preparation, or stop at the exact command requiring authorization. Nothing was dispatched or published for this inventory.

## First native integration candidate and Linux lane

RightPass `11dbe227f39830de5e2e118ba0927ce17ca52b58` stages native mode only in a named, verified synthetic tester engine.
J-009 selects that mode for its source, target and restart; J-008 clears the flag. Installed behavior stays unchanged.
RightKit [b22822179](https://github.com/bogusyogi/rightkit/commit/b2282217994827f9c9fb9585bc9b64e903c51017) stages and
validates native restore, publishes without overwriting an existing vault, and adds the opt-in Apple chooser ABI and Swift
bridge. OS-managed live chooser key custody, paired index publication, and crash reconciliation across credentials and
vault state are not complete. The app still requires the actual compatible RightKit registry versions; neither J-008 nor
J-009 ran here.

Debian 13 x86_64 checked out exact RightPass `11dbe22`; no native build started. The host could not bootstrap Gate or
the pinned Rust/Go toolchains through available official endpoints and lacked WebKitGTK developer libraries and a
desktop login session. This is a qualification blocker, not a native test failure or a pass. The default application
CI matrix builds macOS and Windows; its Ubuntu preflight job is not a Linux app build.

The independent Chromium core package tree `0cc013fc36d130959523192a3b231fe191a3cdaf` passed 257/257 tests on both
Mac and Debian. On Debian the repository packer validated all six declared manifest files and the two public exports
loaded from the extracted tarball. Linux was an independent diagnostic (Node 24.24.0/pnpm 11.25.0), not the CI
publication toolchain. Exact Linux diagnostic tarball SHA-256:
`53dd926814724372821014349ec10092b88ab9aa935f4a759ede89312149fb11`.

## Published packages and exact consumers

| npm version | CI source and workflow | SHA-512 registry integrity |
|---|---|---|
| `@rightkit/vault-extension-core@0.3.2` | [Successful owner npm run](https://github.com/bogusyogi/rightkit/actions/runs/51690619685), main `ef700063b4c3796dd0bec294efe5b197f9e203fc` | `sha512-IGwg/82GdJVwjpXm2ck/XWphqGxpEw+w4DHeDa0WmoZ8U5ynFEVq6KWOrVOoSXN7dG4OyIDKNhcb4MIiFHcXjg==` |
| `@rightkit/vault-ui@0.3.0` | [Successful owner npm run](https://github.com/bogusyogi/rightkit/actions/runs/51690829644), main `cd2375959c5d2e330f5cd79929d7359981a10f90` | `sha512-kgUDN97ROohZyzV7FkrcwxsBjoku+6YPBpKww+zbywlonUIzLsWCI8ITGTFYcjsMKfCZnh9+kD94/hXlms5LoA==` |

Public npm returned both exact versions. The published provenance statements name the matching GitHub owner workflow
and commits above. [Chromium app review commit `976800e`](https://github.com/bogusyogi/rightpass/commit/976800e78cfbcb9dd1f89b33887f40ad066b093f)
now uses the public 0.3.2 archive in its real lock, not a local source mapping. Frozen install, build and all 14 static/package
checks passed. No native-host, installed-browser or deployed app claims follow.

The root app lock refresh on the native restore candidate stopped at `@rightkit/ci@0.5.5`: npm offers 0.5.4 but not the
pinned 0.5.5. No partial root lock was committed. Native sync also depends on unpublished shared `rightkit-db 0.5.14`.
[Native RightKit hosted CI](https://github.com/bogusyogi/rightkit/actions/runs/51690800910) stopped at publish-route,
hygiene and ownership jobs before the native matrix; no signed/app or Linux-native qualification follows. No shared
package, RightPass app, or browser-store distribution was published.
