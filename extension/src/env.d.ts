// The slice of the WebExtension API this extension uses: what the core's background controller and popup need. Chromium's
// `chrome` and Firefox's `browser` (both promise-based in MV3) share it. A global script: no imports, no exports
// (type-only `import()` types do not make it a module).

type ExtApi = import("@rightkit/vault-extension-core").BackgroundBrowser & import("@rightkit/vault-extension-core").PopupBrowser;

declare var chrome: ExtApi;
declare var browser: ExtApi | undefined;

// The core's page rules and page agent. scripts/build.mjs puts them ahead of content.js as one const, so the script stays classic.
// Typed from the core, so a change to a core signature is a type error here.
declare const pageRules: import("@rightkit/vault-extension-core").PageRules;
