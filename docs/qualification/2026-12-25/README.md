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
