# Lane L3 handover (sync server and account service)

## Heads, branch `lane/l3-server`
- RightKit `92380def3` (includes merges of `lane/l2-format` at 114427439 and `lane/l1-web`).
- Ward: this commit (only `deploy/` changed by L3).

## Crates owned
`rightkit-vault-sync-server`, `rightkit-vault-sync-worker`, `rightkit-account-service`, `rightkit-account-client` (publishable).

## Works (local only; nothing on a real Cloudflare account, nothing deployed)
- `/v2/auth/{challenge,prove,rotate,header,enroll,recover}` to contracts 1.2; log compaction; migrations 0009 to 0011.
- Account service: the C4 routes plus `/login/bind`; set-up on a Worker through `apply_over`; vault bundle from R2 `BUNDLE`.

## Checks at this head
| Command | Result |
|---|---|
| `cargo test -p rightkit-vault-sync-server --features selfhost` | pass (97 unit, 11 + 1 ignored, 1 + 1 + 14 + 2 integration) |
| `cargo test -p rightkit-vault-sync-worker` | pass |
| `cargo clippy -p rightkit-vault-sync-server --all-targets --all-features` | pass |
| `cargo build --release -p rightkit-vault-sync-worker --target wasm32-unknown-unknown` | pass |

Not rerun at this head (last results at earlier heads):
- Account service and client tests, and their wasm32 builds: passed.
- `browser_auth -- --ignored` against `wrangler dev` with local D1: passed at 449eef33a. It does not call `/v2/auth/recover`.
- `node scripts/preflight.mjs`: failed with 20 findings (version bumps for nine published crates after L2's version change, INDEX.md, ownership catalog). The lead took the catalog and version bumps.
- Independent review: not run. No `gate` in the container.

## Old `/v2/recovery/*` routes
With `ACCESS_TICKET_PUBLIC_KEY` set, all answer 404 except `register`. Without it they behave as before (other apps use the same Worker; so would a Ward deploy with no ticket key, which the lead may want closed). The gate is in `admit_route_with_headers`, `rightkit-vault-sync-server/src/service.rs`. Only `register` has a Rust client (L2 `driver/recovery.rs`); the others were called by `packages/vault-web/src/enroll/transport.ts`, which L1 deleted. The handlers and their tests remain.

## Next, in order
1. Merge `lane/l2-format` once it moves past 114427439; test `recover` and recovery rotate with L2's client. The HTTP test `tests/l2_client_http.rs` signs those two itself.
2. L2 still never sends `?compacted=1`, so compaction never runs.
3. Upgrade check (old claimed Worker to new) not rerun since the X-Wing format change; no committed test.
4. Measure Worker CPU (compaction, `apply_over`) on a scratch account.
5. Open for a ruling: `/login/bind` replaces the login and accepts a recovery ticket alone; an access ticket also reaches the user's Worker, which could use it to rebind.
