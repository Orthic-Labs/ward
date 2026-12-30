# Web release merge gates

Plan step P1.8. The list is `docs/WARD-HANDOVER.md` section 3.2: no merge to `main` until all pass. Nothing below has been
run since this table was made (30 December 2026).

| # | Gate | Result | Evidence |
|---|---|---|---|
| 1 | The Rust setup path in a real browser, on the preview | not run | |
| 2 | The regression register | not run | |
| 3 | A brand-new free Cloudflare account, every extra first-time step recorded (payment card for R2, `workers.dev` address, email verification, public OAuth apps switched off). Adrian creates the account | not run | |
| 4 | One Safari run (needs "Allow Remote Automation", or by hand); Edge if available | not run | |
| 5 | After Ward's access is revoked in Cloudflare, the sync server and vault keep working | not run | |

Gate 1 said "both sign-in and token". The token screen has been removed, so only sign-in is left to run.

After all pass, and only with Adrian's yes: merge with the switch on, deploy, and make the OAuth app public.

## Local review aids (not gates)

`browser-check-setup.py` and `browser-check-oauth-popup.py` drive a local build served by
`serve-with-isolation-headers.py web/dist`, with the account service and Cloudflare faked. Rewritten against the current
screens on 30 December 2026: not run.
