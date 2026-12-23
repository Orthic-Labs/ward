// Content script: top frame only (manifest all_frames false, and re-checked by the core), isolated world only (no `world`
// key in the manifest). It never touches native messaging or the vault. What it does on a page is the core's page agent
// (startPageAgent); this file gives it the extension's runtime and draws the lockdown banner. It has no imports on purpose:
// it is a classic script, built as one file.
(() => {
  "use strict";
  const api: ExtApi = globalThis.browser ?? globalThis.chrome;

  // ---- the lock banner ------------------------------------------------------------------------------------------

  // A closed shadow root, styled through the style object only (a page's content security policy can block a style
  // element or attribute). It is a notice for the person, not a boundary: the page can remove it, and the refusal does
  // not depend on it.
  let bannerHost: HTMLElement | null = null;

  function showBanner(show: boolean): void {
    if (!show) {
      bannerHost?.remove();
      bannerHost = null;
      return;
    }
    if (bannerHost?.isConnected) return;
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "closed" });
    const bar = document.createElement("div");
    bar.setAttribute("role", "status");
    bar.textContent = "RightPass is locked while an agent is using the browser. No logins are filled or saved.";
    const s = bar.style;
    s.setProperty("all", "initial");
    s.setProperty("position", "fixed");
    s.setProperty("top", "0");
    s.setProperty("left", "0");
    s.setProperty("right", "0");
    s.setProperty("z-index", "2147483647");
    s.setProperty("padding", "6px 12px");
    s.setProperty("font", "13px system-ui, sans-serif");
    s.setProperty("color", "#fff");
    s.setProperty("background", "#7a1f1f");
    s.setProperty("text-align", "center");
    shadow.append(bar);
    (document.documentElement ?? document).append(host);
    bannerHost = host;
  }

  pageRules.startPageAgent({ runtime: api.runtime, showBanner });
})();
