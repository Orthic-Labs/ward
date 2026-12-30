# What Ward ships

Plan step P0.11, recorded 29 December 2026 on `feat/cf-setup-relay-and-signin-apps` at `9a39ad9`, and against the live site the same day. It records versions and hashes, and re-checks every RightKit finding of the [repository audit](../plans/2026-12-29-audit/01-REPO-AUDIT.md) at the published version Ward pins. Every check below is a source read or a download. No finding was run.

## The live site is not this branch

`https://ward.orthiclabs.com` serves a build of commit `26cbed82` (`main`, 28 December). That commit pins `@rightkit/vault-web` 0.5.1 and `rightkit-vault-wasm` 0.3.2, older than the branch (0.6.2 and 0.4.0). It has no one-click Cloudflare setup and no setup forwarder: `/api/cf-setup/*` answers with the page itself.

### Live headers on `/`

```text
cache-control: no-cache
content-security-policy: default-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; manifest-src 'self'; require-trusted-types-for 'script'; trusted-types rightkit-worker; frame-ancestors 'none'
cross-origin-embedder-policy: require-corp
cross-origin-opener-policy: same-origin
cross-origin-resource-policy: same-origin
permissions-policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), clipboard-read=(self), clipboard-write=(self)
referrer-policy: no-referrer
strict-transport-security: max-age=63072000; includeSubDomains
x-content-type-options: nosniff
x-frame-options: DENY
access-control-allow-origin: *
```

`access-control-allow-origin: *` is added by the host and is not in the build's `_headers`. The files are public and carry no user data.

### Live files

Each was downloaded and hashed. All match the live `build-manifest.json`.

| File | SHA-256 |
|---|---|
| `index.html` | `9978601aa1b2f1ecebc2706de1a386521d38acdd83804f56806fb29b0c5b6ba4` |
| `assets/rp_wasm_bg-DxkVt0td.wasm` | `8a6d5fdc3e8cff6bfaf4d793a2cff8154a79f39e511696897d0cbfc1a99f303e` |
| `assets/index-bmF3yYcc.js` | `1206048cab63b0746fe033e274c2d0c5937b81b6983447b023554a5eb03ce602` |
| `assets/vault.worker-DOLLWoey.js` | `a1711d9a03f54dd9ef18be0d3823bfddb75f2fbdf8fc2e0b4b39e6c7299b9995` |
| `assets/worker-f8G83fv6.js` | `54c98a5be75693b209f216b2a24bbb63f6bfbf2cbb277014426312d63c218879` |
| `assets/style-CUiBalF2.css` | `07f6da01ee8f2a38232157333bc85d92e7ab395f5d1565145c957397ff43c67c` |
| `assets/favicon-BW_apx7y.svg` | `d05d9ef6e441ecb224f53a405b3cd6b0497d4455c30e71219f0c71a65809800d` |
| `assets/apple-touch-icon-D1KCHMEw.png` | `44390fc336252cdfe9ca7e2c6241e822c29ffe735e1421d8be55d61591865698` |
| `build-manifest.json` | `72a1903fba3a2cedc0d6440640a8364c6753bc51b926a619a723c7ba9cac72b7` |

## Built WASM for the branch

`rp_wasm_bg.wasm` built from `9a39ad9` (`rightkit-vault-wasm` 0.4.0, `wasm-bindgen` 0.2.130, rustc 1.100.1, Linux x86-64), with `pnpm run wasm:build` in `web/`:

```text
114bbe70fe04854ac0e6e559ec49c38f60e3142f3690c9380887ea0c0f31a98e
```

Two builds from two different folders on one machine gave the same bytes. A second machine has not rebuilt it (plan step P8.1). Nothing serves this file yet.

## Pinned RightKit versions

### npm

| Package | Version | Where | Tarball SHA-256 |
|---|---|---|---|
| `@rightkit/vault-web` | 0.6.2 | `web/` | `763d0eaca7927db862c3f8cf8dae6641e6ac63ed60d1f21cb3ef7f6800fdad84` |
| `@rightkit/vault-web` | 0.5.1 | live site | `b0f6f03a2b27d6cfed341a01fb4e4219919a84c6e735de4621b3ef5ec9765f3b` |
| `@rightkit/vault-ui` | 0.3.0 | app, `web/` | `d4381936cef8d83f6ee33f20c0970b9d4e749eab32a1ce91a50fa83247fe907d` |
| `@rightkit/vault-extension-core` | 0.3.2 | `extension/` | `3da6d2b704f81a20c65e1f0f34c280cac6bed3b8ae76d8e64c513bd5beba6b08` |
| `@rightkit/cloudflare-workers` | 0.1.0 | `web/` (the user's sync Worker) | `be4485e95788a27172cabe0b8b76804801d101505eb4959a4e4545efe47d15e3` |

The sync Worker inside `cloudflare-workers` 0.1.0 is `rightkit-vault-sync-worker` 0.2.0, built from RightKit `c429d754`.

Every `@rightkit` pin in the three manifests:

| Package | Version | Manifest |
|---|---|---|
| `@rightkit/app-update` | 0.4.14 | `package.json` |
| `@rightkit/legal` | 0.6.6 | `package.json` |
| `@rightkit/legal-ui` | 0.5.0 | `package.json` |
| `@rightkit/license` | 0.3.8 | `package.json` |
| `@rightkit/logs` | 0.1.11 | `package.json` |
| `@rightkit/onboarding` | 0.6.18 | `package.json` |
| `@rightkit/platform-ui` | 0.4.9 | `package.json` |
| `@rightkit/react-shell` | 0.9.6 | `package.json` |
| `@rightkit/settings-ui` | 0.9.2 | `package.json` |
| `@rightkit/tauri` | 0.4.10 | `package.json` |
| `@rightkit/tauri-shell` | 0.1.6 | `package.json` |
| `@rightkit/theme` | 0.4.0 | `package.json` |
| `@rightkit/vault-ui` | 0.3.0 | `package.json` |
| `@rightkit/ci` | 0.5.7 | `package.json` |
| `@rightkit/lint` | 0.2.4 | `package.json` |
| `@rightkit/qa` | 0.8.0 | `package.json` |
| `@rightkit/qa-chrome` | 0.2.0 | `package.json` |
| `@rightkit/platform-ui` | 0.4.9 | `web/package.json` |
| `@rightkit/vault-ui` | 0.3.0 | `web/package.json` |
| `@rightkit/vault-web` | 0.6.2 | `web/package.json` |
| `@rightkit/cloudflare-workers` | 0.1.0 | `web/package.json` |
| `@rightkit/theme` | 0.4.0 | `web/package.json` |
| `@rightkit/vault-extension-core` | 0.3.2 | `extension/package.json` |

### Swift

`https://github.com/Orthic-Labs/rightkit`, tag `0.17.0`, revision `56a5df599cf1b445a4626ac4d93137370e7edc1d` (`apple/Package.resolved`).

### Rust: desktop, CLI, MCP, broker, mobile (`Cargo.lock`)

| Crate | Version | crates.io checksum |
|---|---|---|
| `rightkit-agent-tools` | 0.4.17 | `409d9e9188d958b88c703d5eb1ffa71a8d49b04d01f201c4a3989b4aba0b8d0f` |
| `rightkit-android` | 0.3.11 | `3ffb2c3c2d484fa85e26a7e66b6ed5a20243cd3c0284c81689e00a9febdf84ec` |
| `rightkit-app-cli` | 0.1.0 | `1f8487bc021748a6fb7790a7f88bf60a05c153a1862c98d599c69abe5d7e3dd9` |
| `rightkit-app-settings` | 0.4.9 | `8fe5c5d6ce7abef8fdfc350bf835fd768042e000a7fde55dbc4448c704737f3d` |
| `rightkit-automation` | 0.7.18 | `9b9199a6bb2c2c1c8ff8f7bb910b2f4b5aee8da26867d356eb1b0681fa5358c6` |
| `rightkit-autostart` | 0.1.3 | `436391a901cb5541364bb28302b04f16b7811d53e44a4c340af8341147b559ba` |
| `rightkit-build-script` | 0.1.1 | `6d71179ac7a486d52de126ed27761e57e1bf8e712ca630577ca7526ff754afbd` |
| `rightkit-child-process` | 0.5.23 | `3705f3db93e33881b0892058932463676c665da4eb8e3444aeca92d831c92699` |
| `rightkit-clipboard` | 0.1.3 | `e2103766cb3101adaa01198e63ec91c66fdb99cbc63f9576fcccc03ac6efeaae` |
| `rightkit-control` | 0.7.0 | `0cb2946ab17aa5da220a7b2729813eb77f95d92c116666d93a7059fed93fbe6f` |
| `rightkit-crash` | 0.4.7 | `9e6180817ceee203caff7865cf09d68df877ca1ebb77a32dbf59ce3dda18b107` |
| `rightkit-credentials` | 0.5.18 | `e4785c9cf1fe3187b6defcbacba2e5ba1b024b2daed39c0f59ec7e8fe8d9bc5b` |
| `rightkit-crypto` | 0.1.4 | `1776cca15cc4f158d4ac2385cb781102a5b1406518b29b8f163a1d999b30e709` |
| `rightkit-daemon` | 0.9.14 | `2ef755f599bc245cc2cbf9aa7245e6bf981c96d88df210a8cc0598aed16848ce` |
| `rightkit-db` | 0.5.15 | `f478b82781b00a0c6db03f66f12d0825c8b7c0c2634bbf8ef54419db0ee2213e` |
| `rightkit-deep-link` | 0.1.3 | `19d5b68673763ca948f41a7688066217bd6e7c212dc4325bf31e2ff3f235e3f9` |
| `rightkit-device` | 0.5.4 | `0edc77410757e97d03e101f86152bbc3f16e8868ea9f397f6214f6407cada155` |
| `rightkit-fs` | 0.5.9 | `d29b7b365f2a4d0628f9aba1b541425173650f6ba2f3f4ef2327d44c21adf214` |
| `rightkit-hotkeys` | 0.1.11 | `6d076f9eb1ad7ed95c3c54fba3797bae5041caedd149c8b38e595f503b1b40f9` |
| `rightkit-http` | 0.4.5 | `12e028b8ea34876480ca60eec1a126d073120e51750d078b8afd58560c2bf560` |
| `rightkit-identity` | 0.1.4 | `6500178afb1a52a366e6ac0a5177fc3895a73aa5fc5cf73f35745d5ec9a7da3d` |
| `rightkit-instance` | 0.2.0 | `236bebcdc14a3d9b1272c7d119e63ade805e10f4edf2280d1359f59aa07ea5e0` |
| `rightkit-job-queue` | 0.6.8 | `ea5aeab44cb1c84b64aab7286b11364dd5b17aed378f87c0fab65a36e90a4bc4` |
| `rightkit-license` | 0.3.7 | `178ec43ab2de5600983f2e274ff096f4e2f17f07e3eaa2de67c562050786fefe` |
| `rightkit-logs` | 0.4.10 | `a5d8bc472fbd442853612a1d7b9f9066368d2f3598735f1a2190aa392442eaae` |
| `rightkit-mcp` | 0.11.1 | `a40babea1c743f89760687d409e0b85cc817513e4aac4a5ad0dfc106959fbe56` |
| `rightkit-notifications` | 0.1.4 | `19d6cd12f151036c65321feefa67966bcc18bbb7837aaea2fa065cd936b98123` |
| `rightkit-passkeys` | 0.2.6 | `0357dac67edcc3fdd2e5dc59f2add715036733c6c715cd914c98a63d69236ef7` |
| `rightkit-password-vault` | 0.3.7 | `34efb5ec333a8bedea7e7be4b07c5fb851b213f0d9b10270204daf71af31bfca` |
| `rightkit-power` | 0.2.1 | `78dac4d3c128c1057ac6c16b70aac4febe0f5ce69f7a071623ad52aea09fd719` |
| `rightkit-presence` | 0.1.3 | `48e551f58b5e9ec62404b41c089ffbce9cedf11ca37ec4ad15acbc16e6937c81` |
| `rightkit-qa-host` | 0.2.0 | `b1daaecabea129be2306d8414d7d57ec9de40e48dc6fa7afbca3eb60457f5ee9` |
| `rightkit-roots` | 0.3.6 | `ff27e009244ffc5a81830925d3ee761facbf1176f9f3edf6a62dc4e85b9fbdab` |
| `rightkit-sidecar` | 0.3.6 | `53f3d3c12c3b8bd80852b3222b5ea6ef4fe3d3cdbbc38ed5f8af5ea6e619f5d2` |
| `rightkit-signal` | 0.1.1 | `488ae331dfb66b73906b003479f70ba12502b44e2ec9190a0aff67feb71c5fe1` |
| `rightkit-sys` | 0.1.1 | `a1ba6011d9522dc8405f011196ae9c1f8a0d78b694d7ab5ccdf4387243fa9982` |
| `rightkit-tauri-shell` | 0.10.0 | `a6e8eb4c9645c4dec51713e8a225e2cf8cac813be01786b573479ee7f701bed1` |
| `rightkit-time` | 0.1.6 | `819c2cba2d54af9e1a0e9fa75413bedb41471e735cd137d5f9af51ec4250b7cd` |
| `rightkit-vault-agent` | 0.2.1 | `a1a0c6f1ef82d350cdb3eb632d4fd9e9b973866809d4595a584d3f48abb569c4` |
| `rightkit-vault-cli` | 0.2.1 | `7c38ef8b7a9b7b881e33dd7a75024919b85d698d2cc21011cbf7c63692888ebd` |
| `rightkit-vault-connectors` | 0.2.0 | `5e723aa9ab5cfe3fb41b43ec402c3373015f384a4f04bff1209468ae7af08067` |
| `rightkit-vault-engine` | 0.5.1 | `3da31adad5563147b49e44cc429f4e1c03cd91dd5cd39bb284997e21afe5a7cb` |
| `rightkit-vault-health` | 0.2.0 | `7f7d9e9ce095c33f18953042cbc862470c46bf13a13bfac7d52d4c210c01c22d` |
| `rightkit-vault-import` | 0.2.2 | `8ce4f730eea3b46ceff0f3fca0840c53ecf9d32d13ba8cfab876bf06000bed35` |
| `rightkit-vault-mcp` | 0.3.0 | `a592cd3fab9dae4b72a1070ad46f182a3b91544cb1dd6179eb8bfb9ae24d3383` |
| `rightkit-vault-native-host` | 0.2.0 | `4d5aa952dddbc85a8d6a6e7e6bbd11cc4549ad10d43bf0109e39f446c73d630a` |
| `rightkit-vault-provider` | 0.1.3 | `d637459e792b5957ac91032c92153a3073bf927456ee0b516e07cdcd5768f221` |
| `rightkit-vault-provider-ffi` | 0.3.1 | `99ec0d41478cfdf24cda48adc25e3c2fcd7991ff1248bc45ff713bc780117290` |
| `rightkit-vault-ssh` | 0.2.0 | `6f26a1cf36fbd599cbdcf2638529b9390c80c293e3c7700b05835c4c59b9e9bc` |
| `rightkit-vault-sync` | 0.2.1 | `65c7a4ce32f04b97dc88aac4e2e8f25e1e40ff50a4e003812916f9a084acf9f7` |
| `rightkit-vault-workload` | 0.1.2 | `182d47274b1abd7eb05eb4bdbe498f54209578fece594a8f9e777ed3fb3d2f78` |
| `rightkit-wait` | 0.1.0 | `ac1e145b03f33a21ba8bae53480c4af9d44e27fee0aa6fe67f743c72aa68d30d` |

### Rust: web WASM (`web/wasm/Cargo.lock`)

| Crate | Version | crates.io checksum |
|---|---|---|
| `rightkit-fs` | 0.5.9 | `d29b7b365f2a4d0628f9aba1b541425173650f6ba2f3f4ef2327d44c21adf214` |
| `rightkit-identity` | 0.1.4 | `6500178afb1a52a366e6ac0a5177fc3895a73aa5fc5cf73f35745d5ec9a7da3d` |
| `rightkit-password-vault` | 0.3.7 | `34efb5ec333a8bedea7e7be4b07c5fb851b213f0d9b10270204daf71af31bfca` |
| `rightkit-vault-sync` | 0.2.1 | `65c7a4ce32f04b97dc88aac4e2e8f25e1e40ff50a4e003812916f9a084acf9f7` |
| `rightkit-vault-wasm` | 0.4.0 | `7517b032386e55f8e1658000aee9d9e64551dcd7118edf975e9d93b5d73e7fd4` |

The web lock at the live commit (`26cbed82`) differs in `rightkit-vault-wasm` 0.3.2, `rightkit-vault-sync` 0.2.0, `rightkit-fs` 0.5.3 and `rightkit-identity` 0.1.3; `rightkit-password-vault` is 0.3.7 in both. The older versions were not re-read, so "Live" below is only as good as that.

## RightKit findings at the pinned versions

"Present" means the code the finding describes is in the pinned version. "Live" says whether the finding applies to the site as served today.

| Finding | Pinned version read | Present | What was seen | Live |
|---|---|---|---|---|
| A3 iPhone passkey creation cannot succeed | RightKitSwift 0.17.0 | Yes | `PasskeyRegistrationHandoff` carries only `rpID` and `userName`; `createPasskey` refuses a draft without a 32-byte `clientDataHash` | n/a |
| S1 host hands a password to any local program | `rightkit-vault-native-host` 0.2.0, `rightkit-password-vault` 0.3.7 | Yes | `check_extension_reveal` checks the field and the URL match, nothing about the caller | n/a |
| S2 setup token passes through Orthic's forwarder | `@rightkit/vault-web` 0.6.2 | Yes | All setup calls go to `/api/cf-setup/*` with the user's bearer token | No: no forwarder is served |
| S3 no lock while setup holds keys | `vault-web` 0.6.2, 0.5.1 | Yes | `isUnlocked` leaves enrolment out on purpose | Yes |
| S4 agent identity is the program plus the OS user | `rightkit-vault-agent` 0.2.1 | Yes | Module comment says the peer expectation names the program, not the agent | n/a |
| S5 KDF settings not authenticated | `rightkit-password-vault` 0.3.7 | Yes | `root_aad` binds account and purpose only | Through the WASM's vault crate |
| S6 revision flags outside the seal | `rightkit-password-vault` 0.3.7 | Yes | `RevAad` leaves out parents, `updated_at`, `tombstone`, `purge_after`; no vault-wide integrity value | Yes |
| S7 password change needs no current password | `rightkit-password-vault` 0.3.7 | Yes | `vault.change_password` takes `new_password` only | n/a |
| S8 revoking a device keeps the root key | `rightkit-password-vault` 0.3.7, `rightkit-vault-sync` 0.2.1 | Yes | `mirror.rs` rotates collection keys; nothing calls `rotate_root` outside the vault's own tests | Not re-read (live has sync 0.2.0) |
| S9 lookup index never attached | `rightkit-password-vault` 0.3.7, `rightkit-vault-engine` 0.5.1 | Yes | `attach_web_chooser_index` has test callers only | n/a |
| S11 no cron; claimed Worker never upgraded | `vault-web` 0.6.2 | Yes | No schedules call, although the Worker manifest lists `17 3 * * *`; a claimed Worker is never overwritten | No setup served |
| S12 storage cap counts the whole log | `rightkit-vault-sync-worker` 0.2.0 at `c429d754` | Yes | `head.bytes_cum` against the cap (setup sets 262,144,000 bytes); compaction omitted by design comment | Users' Workers, if set up |
| S13 approval is a click | `rightkit-vault-agent` 0.2.1 | Yes | No user-presence call in the agent crate or the engine | n/a |
| S14 `--stdio` engine accepts owner methods | `rightkit-password-vault` 0.3.7 | Yes | `stdio_owner` has no launch secret | n/a |
| S16 biometrics only on phones | `rightkit-android` 0.3.11, RightKitSwift 0.17.0 | Yes | Android key is strong-biometric only. RightKitSwift now offers a passcode option; Ward picks `.biometryCurrentSet` (`WardVaultAssembly.swift`) | n/a |
| S17 Touch ID needs a keychain access group | `rightkit-credentials` 0.5.18 | Suspected, as before | The requirement is in the crate; no such entitlement was found in Ward's desktop app. Needs a signed Mac build | n/a |
| S18 no persistent storage request | `vault-web` 0.6.2, 0.5.1 | Yes | No `storage.persist` call | Yes |
| S19 iPhone never runs the inactivity check | RightKitSwift 0.17.0 | Yes | `checkInactivityTimeout` has no caller; Ward calls only `didBecomeActive` | n/a |
| S20 open format questions | `rightkit-password-vault` 0.3.7 | Yes | Attachment data binds only the attachment id; password bytes used unnormalised; bodies not padded | Yes |
| S22 broker key readable by its agents | `rightkit-vault-workload` 0.1.2 | Yes | Both seeds written as hex to an owner-only file | n/a (not shipped) |
| S23 the dev window trusts whatever answers on port 5190 | `rightkit-tauri-shell` 0.10.0 | Yes | `tauri.conf.json` loads `http://127.0.0.1:5190`; Ward trusts its host services by the window label `main` (`services.rs`, `ServiceTrust::for_labels`) | No: development builds only |

## Findings in Ward's own files

| Finding | Here | Note |
|---|---|---|
| A2 iPhone sync never started | Yes | `makeSyncCoordinator()` has no caller |
| S10 page may connect to any `*.workers.dev` | Branch only | The live policy is `connect-src 'self'` |
| S15, S21 deploy job | Changed on branch `lane/l10-assurance` | Plan step P0.7; not yet run on GitHub |

## How to repeat

`cargo fetch --locked` for the crates; `https://registry.npmjs.org/@rightkit/<name>/-/<name>-<version>.tgz` for the packages; `git show 56a5df59:<path>` in RightKit for Swift; `curl` the live origin and `sha256sum` each file the manifest lists.
