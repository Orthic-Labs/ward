# RightPass browser extension

## Gesture-only Chromium review candidate

The candidate supports **Chrome (121+) and Chromium Edge**, using RightPass's existing installed native host. Open the toolbar popup, then select the saved item. The action may request approval in the RightPass app depending on the item and policy. The extension fills the selected fields, **not** the submit button; the website ultimately receives a conventional filled password. Create or update records in the RightPass app.

The popup shows current status after checking the native host; there is no persistent lock badge or in-page banner to mistake for live status. When the host is missing or cannot confirm browser lockdown, or an agent is active, the extension refuses. Closing or navigating away from the popup is not an approval to fill a different page.

### Bounds

- No content script on page load, no host permission declarations, no passive capture/save prompts, no remote code, no extension storage, no alarms or native polling, and no in-page credential overlay. No fallback to add any of them. The toolbar gesture gives a temporary `activeTab` grant. Opening the popup does not inject; choosing a fill uses one packaged isolated-world script in the browser-reported top HTTPS document. The `webNavigation` permission is for reading that document identity on demand; this mode registers no navigation listener.
- The same selected document and form must pass the existing before/after host checks, including exact origin, focus, document, lockdown and submit target. Missing document evidence refuses; changing tab or navigating same-origin does not retarget a fill. The browser extension is not an agent workflow: no new password-return endpoint, passkey bridge or generic injection surface.
- Firefox is not claimed for this Chromium candidate. Mozilla's [WebExtensions compatibility data](https://github.com/mdn/browser-compat-data/blob/main/webextensions/api/webNavigation.json) does not list Firefox support for the active document lifecycle signal used by the existing fill gate. Do not replace document-bound delivery with a frame-only fallback. This source does not delete older Firefox artifacts or change installed profiles.

### Build order and qualification

1. Qualify the reviewed `@rightkit/vault-extension-core` 0.3.2 in RightKit using `gate build . --workspace vault-extension-core`. Publish only under a separately authorized release. Refresh this application's package lock through Gate after the actual package exists; do not use dependency overrides in a release.
2. Run this repository's preflight and extension-policy checks on that exact locked candidate, and qualify the resulting packaged native host and extension together. The pack adds no remote code and must reference only vendored production modules.
3. In a disposable Chrome / Edge profile with an approved signed test host and synthetic credentials, verify: zero injection on page load and popup open; one user gesture/one intended document; repeat choice coherently reuses its isolated listener; stale tab, same-origin reload, cross-origin navigation, iframe, missing host or active agent receive no fill; no passive save; no dashboard or launch-time polling; no credential in extension logs/storage. Record browser versions and artifacts. App-path/native/installed proof is separate from shared core tests.

The previous static design is retained in Git history for comparison, not a deployment instruction. This branch is not a published extension or a change to browser settings.
