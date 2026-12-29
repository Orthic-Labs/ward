// Runs in the top frame of https pages. It reports a submitted login, so Ward can offer to keep it, and it writes a fill
// the person chose. No page UI and no native messaging; the rules are the core's page agent.
(() => {
  "use strict";
  const scope = globalThis as typeof globalThis & { wardGesturePageStarted?: true };
  if (scope.wardGesturePageStarted) return;
  const api = pageRules.extensionApi<ExtApi>();
  pageRules.startPageAgent({ runtime: api.runtime, showBanner: () => {} });
  scope.wardGesturePageStarted = true;
})();
