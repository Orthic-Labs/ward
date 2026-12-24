// Runs only in an explicitly selected document. No page UI, passive submit capture, or native messaging.
(() => {
  "use strict";
  const scope = globalThis as typeof globalThis & { rightPassGesturePageStarted?: true };
  if (scope.rightPassGesturePageStarted) return;
  const api = pageRules.extensionApi<ExtApi>();
  pageRules.startPageAgent({ runtime: api.runtime, showBanner: () => {}, capture: false });
  scope.rightPassGesturePageStarted = true;
})();
