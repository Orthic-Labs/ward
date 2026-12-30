// Static policy checks over this extension: the values it allows. The checks are @rightkit/vault-extension-core's, reached
// through extension/scripts/build.mjs (importing it runs no build). Its build, page and background tests run in the core.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Loaded by a non-literal specifier so the typed check needs no declaration for a plain .mjs file.
interface Core {
  codeOnly(source: string): string;
  extensionPolicy(policy: Record<string, unknown>): { name: string; run: () => void }[];
}
const BUILD: string = "../../extension/scripts/build.mjs";
const core = (await import(BUILD)) as Core;

const EXTENSION = new URL("../../extension/", import.meta.url);

for (const check of core.extensionPolicy({
  root: fileURLToPath(EXTENSION),
  sources: ["background.ts", "content.ts", "popup.ts"],
  coreModules: ["background.js", "page.js", "pageJudge.js", "wire.js", "popup.js", "popupVault.js", "host.js", "fill.js", "loader.js"],
  permissions: ["activeTab", "scripting", "nativeMessaging", "webNavigation", "storage", "alarms"],
  extensionCsp: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
  contentMatches: ["https://*/*"],
  contentMode: "capture",
  contentScript: "content.js",
  serviceWorker: "background.js",
  popupPage: "popup.html",
  nativeHost: {
    name: "com.orthiclabs.ward.vault",
    chromium: "native-host-manifests/com.orthiclabs.ward.vault.json",
  },
})) {
  test(check.name, check.run);
}

// The lockdown, the fill order, the capture order and the document each value is written to are the core's background
// controller and its own tests. This app check proves the whole background is one call of it, with these values.
test("background: it only starts the core's background controller, with this app's names, limits and words", () => {
  const text = core.codeOnly(readFileSync(new URL("src/background.ts", EXTENSION), "utf8")).replace(/\s+/g, " ").trim();
  assert.equal(
    text,
    [
      'import { extensionApi, startBackground, webCryptoSigner } from "@rightkit/vault-extension-core";',
      'import { ADDRESS_LABELS, CARD_LABELS } from "./copy.ts";',
      "const api = extensionApi<ExtApi>();",
      'startBackground(api, { hostName: "com.orthiclabs.ward.vault", popupPage: "popup.html",',
      'signer: webCryptoSigner(), offers: { badge: "+" },',
      'gesturePageScript: "content.js", cardLabels: CARD_LABELS, addressLabels: ADDRESS_LABELS, });',
    ].join(" "),
  );
});

// background.ts passes no limits, so the installed core's defaults are what this extension runs with.
test("background: the core's default limits are the ones this app allows", async () => {
  const CORE: string = "../../extension/node_modules/@rightkit/vault-extension-core/dist/background.js";
  const { BACKGROUND_DEFAULTS } = (await import(CORE)) as { BACKGROUND_DEFAULTS: Record<string, number> };
  assert.deepEqual({ ...BACKGROUND_DEFAULTS }, {
    requestTimeoutMs: 15000, pollMinutes: 0.5, maxMatches: 50, maxChoices: 50, maxItemIdChars: 128,
  });
});
