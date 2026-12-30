# Ward browser extension

## What it does

**Chrome (121+) and Chromium Edge**, through Ward's native host. The popup unlocks through the app (Touch ID or Hello), fills, searches, shows, copies, edits and generates, and offers to save or update a login after a sign-in. `Ctrl+Shift+L` (`Cmd+Shift+L`) opens it; Enter fills the first login.

### Bounds

- One content script, in the top frame of https pages: it reports a submitted login and writes a chosen fill. It draws nothing and cannot reach the native host. No host permissions, no remote code.
- The one thing stored is the pairing key and its counter, in IndexedDB; the key cannot be exported. Pairing is approved in the Ward app.
- A submitted password is held in the background's memory only until answered, for two minutes at most, and dropped sooner on a lockdown.
- Fill is a deliberate click, never on load, into the same checked document.
- Firefox is not claimed for this candidate.
- `pnpm run build` also writes `dist-firefox/` and `dist-safari/` (same files, adjusted manifest). Neither has been run in its browser, and neither is claimed.

### Build order and qualification

1. Qualify the reviewed `@rightkit/vault-extension-core` 0.3.2 in RightKit using `gate build . --workspace vault-extension-core`. Publish only under a separately authorized release. Refresh this application's package lock through Gate after the actual package exists; do not use dependency overrides in a release.
2. Run this repository's preflight and extension-policy checks on that exact locked candidate, and qualify the resulting packaged native host and extension together. The pack adds no remote code and must reference only vendored production modules.
3. In a disposable Chrome / Edge profile with an approved signed test host and synthetic credentials, verify: no fill without a click; a submitted login offered as new or update and never for a refused site; one user gesture/one intended document; repeat choice coherently reuses its isolated listener; stale tab, same-origin reload, cross-origin navigation, iframe, missing host or active agent receive no fill; nothing saved without a click; no dashboard or launch-time polling; no credential in extension logs/storage. Record browser versions and artifacts. App-path/native/installed proof is separate from shared core tests.

The previous static design is retained in Git history for comparison, not a deployment instruction. This branch is not a published extension or a change to browser settings.
