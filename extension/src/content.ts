// Content script: top frame only (manifest all_frames false, and re-checked by the core), isolated world only (no `world`
// key in the manifest). It never touches native messaging or the vault. What it does on a page is the core's page agent
// (startPageAgent) and its lock notice (pageNotice); this file gives them the extension's runtime, the notice's words and
// its look. It has no imports on purpose: it is a classic script, built as one file.
(() => {
  "use strict";
  const api: ExtApi = globalThis.browser ?? globalThis.chrome;

  const showBanner = pageRules.pageNotice({
    text: "RightPass is locked while an agent is using the browser. No logins are filled or saved.",
    style: {
      position: "fixed",
      top: "0",
      left: "0",
      right: "0",
      "z-index": "2147483647",
      padding: "6px 12px",
      font: "13px system-ui, sans-serif",
      color: "#fff",
      background: "#7a1f1f",
      "text-align": "center",
    },
  });

  pageRules.startPageAgent({ runtime: api.runtime, showBanner });
})();
