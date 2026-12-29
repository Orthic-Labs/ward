# Lane L1 (web) handover, 29 December 2026

Delete this file once taken over.

## Heads (branch `lane/l1-web` in both repositories)

- RightKit (bogusyogi/rightkit): `c799c34de`. Holds merges of `lane/l2-format` (114427439) and `lane/l3-server`.
- Ward: the commit that adds this file, on top of `39ace84`.

## How to build Ward against RightKit (nothing is published)

Ward pins `rightkit-vault-wasm =0.4.0` and the published `@rightkit/vault-web`, so it does not build as committed.
Temporary, never commit: set the pin in `web/wasm/Cargo.toml` to `=0.5.0`; add `web/.cargo/config.toml` with a
`[patch.crates-io]` entry per local RightKit crate; `cargo update -p rightkit-vault-wasm --manifest-path wasm/Cargo.toml`;
link `web/node_modules/@rightkit/vault-web` to RightKit `packages/vault-web` (after `pnpm build` there);
`pnpm run wasm:build`. Restore `wasm/Cargo.toml` and `wasm/Cargo.lock` afterwards.

## What works, with the checks run

| Check | Result |
|---|---|
| `cargo test -p rightkit-vault-wasm` | 36 unit and 1 service test pass |
| `cargo check -p rightkit-vault-wasm --target wasm32-unknown-unknown` | pass |
| `cargo test -p rightkit-cloudflare-setup --all-features` | 19 pass (before the last re-merge) |
| `pnpm test` in `packages/vault-web` | 123 pass |
| `pnpm test` in `packages/lint` | 67 pass (early in the day) |
| Ward `tsc --noEmit`, `vite build` | pass at `39ace84` |
| Ward `node --test web/scripts/*.test.mjs`, `rightkit-lint web-logic` | 17 pass, 0 findings (before the last re-merge) |
| Headless Chromium, scripted account service and consent page | device-only and Cloudflare sign-up pass; first sync gets 503 from the stand-in |
| `node scripts/preflight.mjs` (RightKit) | FAIL, 19: G29 and G34 (version bumps owed on nine crates), G38 |

`crates/rightkit-vault-wasm/tests/service.rs` runs sign-up, provision, first sync and a second browser's sign-in through
L3's account service and Worker code. Its harness is copied from `rightkit-account-service/tests/routes.rs`.

Not run: `gate` (absent), sign-in in a browser, the three browser check scripts with real `_headers`, real Cloudflare,
Mac, Dell, phone.

## Half-done (RightKit paths)

- Password reset from the recovery code: core only (`crates/rightkit-vault-wasm/src/session.rs:449`, `:483`). No
  command, screen, `cf-prove` flow or Worker rotate. `cf_prove` and `read_cf_prove` (`src/account.rs:125`, `:243`) have
  no caller.
- Claimed-Worker upgrade: sign-up refuses to connect again once synced (`src/signup.rs:353`). L3's provision only claims
  a Worker when the account has no address, so running it again would upgrade.
- New-browser sign-in: a failure after the enroll answer (`packages/vault-web/src/worker.ts:398`) is not retried.
  A forged or stale header is refused, but there is no browser test of the screen.
- Web upkeep (`crates/rightkit-vault-wasm/src/sync.rs:221`) rebuilds the sync client from `Mirror`'s snapshot, which
  drops its `registered` cache. A public method on `Mirror` (L2) would be cleaner.
- Sync address: first sync seals the address held in the stored sign-up record, which is plain until then.

## Next, in order

1. Recovery screen and flow (P1.10, R9).
2. Password change with `POST /v2/auth/rotate` (C2): `Challenge::rotate_body`, then `commit_password`, then upkeep
   publishes the header.
3. Claimed-Worker upgrade (P1.2).
4. Authenticator enrolment (`totp_seed` on sign-up; L3's client does not take one) and `/login/oauth` (R1, C4).
5. Logic lint over `packages/vault-web` with no allowlisted logic: 7 findings, in `session.ts` (3), `signup.ts`,
   `sync-fetch.ts`, `worker.ts`, `enroll/types.ts`.

## Needed from others

- L2 or lead: version bumps for the nine crates that require the new `password-vault` and `vault-sync`.
- Lead: approve the `level-one-account-service` capability (`scripts/ownership/catalog.mjs --approve-new-capabilities`).
- L3: `rightkit-account-service` is `publish = false` and `rightkit-vault-wasm` depends on it, so the latter cannot be
  published.
