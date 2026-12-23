// Static policy checks over the manifest and the sources: the rules that no browser test is needed to prove and that a
// careless edit could break without any type error. They read the files; nothing is executed or loaded.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";
import { check } from "./harness.ts";

function read(relative: string): string {
  return readFileSync(new URL(`../../extension/${relative}`, import.meta.url), "utf8");
}

const manifest = JSON.parse(read("manifest.json")) as Record<string, unknown>;
const SOURCES = ["background.ts", "content.ts", "popup.ts"];

// The build helpers, loaded by a non-literal specifier so the typed check needs no declaration for a plain .mjs file.
// Importing the file runs no build: its main guard only runs it as the entry point.
interface BuildHelpers {
  pageRulesSource(pageJs: string): string;
  assertClassicScript(text: string, file: string): void;
}
const BUILD: string = "../../extension/scripts/build.mjs";
async function loadBuild(): Promise<BuildHelpers> {
  return (await import(BUILD)) as BuildHelpers;
}

// A stand-in for the core's compiled page.js: the four rules, each an export function or const.
const CORE_PAGE_JS = [
  "export const MIN_VISIBLE_OPACITY = 0.1;",
  'export function visibleToPerson(facts) { return facts.hit === "self"; }',
  "export function originOf(url) { return url; }",
  "export function submitTargetOf(formAction, buttons) { return formAction; }",
  "export function capturedPassword(values) { return values[0] ?? null; }",
  "",
].join("\n");

// Block comments, whole-line comments and trailing " // " comments removed, so prose cannot trip a code pattern.
function code(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\s\/\/\s.*$/gm, "");
}

// The text from `from` up to the next `to`; both must be there.
function between(where: string, from: string, to: string): string {
  const start = where.indexOf(from);
  assert.equal(start >= 0, true, from);
  const end = where.indexOf(to, start + from.length);
  assert.equal(end > start, true, to);
  return where.slice(start, end);
}

check("manifest: MV3, no incognito, exactly these permissions and no host permissions", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.incognito, "not_allowed");
  assert.deepEqual([...(manifest.permissions as string[])].sort(), ["activeTab", "alarms", "nativeMessaging", "webNavigation"]);
  for (const key of ["host_permissions", "optional_permissions", "optional_host_permissions", "externally_connectable", "web_accessible_resources", "sandbox", "commands", "omnibox", "devtools_page"]) {
    assert.equal(key in manifest, false, key);
  }
});

check("manifest: strict extension CSP, no remote code", () => {
  const csp = (manifest.content_security_policy as Record<string, string>).extension_pages;
  assert.equal(csp, "default-src 'none'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'");
  assert.equal(/unsafe-eval|unsafe-inline|wasm-unsafe-eval|https?:|\*/.test(csp), false);
});

check("manifest: one content script, https only, top frame only, isolated world, no about:blank", () => {
  const scripts = manifest.content_scripts as Record<string, unknown>[];
  assert.equal(scripts.length, 1);
  const only = scripts[0] as Record<string, unknown>;
  assert.deepEqual(only.matches, ["https://*/*"]);
  assert.equal(only.all_frames, false);
  assert.equal(only.match_about_blank, false);
  assert.equal(only.match_origin_as_fallback, false);
  assert.equal("world" in only, false); // the default is the isolated world; MAIN is never named
  assert.deepEqual(only.js, ["content.js"]);
  assert.equal("css" in only, false);
});

check("manifest: the background is a module and the popup is the only page", () => {
  const background = manifest.background as Record<string, unknown>;
  assert.equal(background.type, "module");
  assert.equal(background.service_worker, "background.js");
  assert.equal((manifest.action as Record<string, unknown>).default_popup, "popup.html");
  assert.equal("options_ui" in manifest, false);
  assert.equal("chrome_url_overrides" in manifest, false);
});

check("sources: no remote code, no dynamic code, no HTML injection", () => {
  for (const name of SOURCES) {
    const text = code(read(`src/${name}`));
    assert.equal(/\beval\s*\(/.test(text), false, `${name}: eval`);
    assert.equal(/new\s+Function\b/.test(text), false, `${name}: new Function`);
    assert.equal(/\bimportScripts\b/.test(text), false, `${name}: importScripts`);
    assert.equal(/\bimport\s*\(/.test(text), false, `${name}: dynamic import`);
    assert.equal(/\b(innerHTML|outerHTML|insertAdjacentHTML)\b|document\.write/.test(text), false, `${name}: html injection`);
    assert.equal(/https?:\/\//.test(text), false, `${name}: a URL`);
    assert.equal(/createElement\(\s*["']script["']/.test(text), false, `${name}: script element`);
    assert.equal(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/.test(text), false, `${name}: network`);
  }
});

check("sources: no persistence of any kind (no chrome.storage, no web storage, no IndexedDB, no cookies)", () => {
  for (const name of SOURCES) {
    const text = code(read(`src/${name}`));
    assert.equal(/\.storage\b|localStorage|sessionStorage|indexedDB|caches\b|document\.cookie|\.cookies\b/.test(text), false, name);
  }
});

check("sources: nothing injects into the page's own world", () => {
  for (const name of SOURCES) {
    const text = code(read(`src/${name}`));
    assert.equal(/executeScript|registerContentScripts|\.scripting\b|world\s*:/.test(text), false, name);
  }
});

check("content script: a classic script, with no imports and no exports", () => {
  const text = code(read("src/content.ts"));
  assert.equal(/^\s*(import|export)\b/m.test(text), false);
  assert.equal(/window\.top\s*!==\s*window/.test(text), true);
});

check("content script: the page rules come from the core, and no copy of them remains", () => {
  const text = code(read("src/content.ts"));
  for (const rule of ["submitTargetOf", "visibleToPerson", "capturedPassword"]) {
    assert.equal(text.includes(`pageRules.${rule}(`), true, rule);
  }
  assert.equal(/const originOf\b|new Set\(values\)|parseFloat\(|MIN_VISIBLE/.test(text), false);
});

check("build: the core's page rules go ahead of content.js as one const, with the export keywords stripped", async () => {
  const build = await loadBuild();
  const rules = build.pageRulesSource(CORE_PAGE_JS);
  assert.match(rules, /^const pageRules = \(\(\) => \{/);
  assert.match(rules, /return \{ originOf, submitTargetOf, visibleToPerson, capturedPassword \};/);
  assert.match(rules, /^function visibleToPerson\(facts\)/m);
  assert.equal(/^\s*export\b/m.test(rules), false);
  // Parsed as a classic script: an import or an export anywhere in it would be a syntax error here.
  new Script(`${rules}\nconst compiledContent = 1;`, { filename: "content.js" });
  build.assertClassicScript(`${rules}(() => {\n  "use strict";\n})();\n`, "content.js");
});

check("build: the build step writes pageRules into content.js ahead of the classic-script check", () => {
  const text = code(read("scripts/build.mjs"));
  const write = text.indexOf("writeFileSync(contentPath, rules + compiled)");
  assert.equal(write >= 0, true);
  assert.equal(text.indexOf("assertClassicScript(readFileSync(") > write, true);
});

check("build: an import in the core's page rules is refused", async () => {
  const build = await loadBuild();
  for (const bad of [
    'import { x } from "./other.js";',
    'export * from "./other.js";',
    'const late = await import("./other.js");',
    "console.log(import.meta.url);",
  ]) {
    assert.throws(
      () => build.pageRulesSource(`${bad}\n${CORE_PAGE_JS}`),
      /imports at run time|exports something other than a function or a const/,
      bad,
    );
  }
});

check("build: an export other than export function or export const is refused, and so is a missing rule", async () => {
  const build = await loadBuild();
  assert.throws(() => build.pageRulesSource(`${CORE_PAGE_JS}\nexport default 1;`), /exports something other than/);
  assert.throws(() => build.pageRulesSource(`${CORE_PAGE_JS}\nexport { originOf };`), /exports something other than/);
  assert.throws(() => build.pageRulesSource(`${CORE_PAGE_JS}\nexport class Extra {}`), /exports something other than/);
  assert.throws(() => build.pageRulesSource(CORE_PAGE_JS.replace("export function capturedPassword", "export function other")), /does not define capturedPassword/);
});

check("build: a content script that is not classic is refused", async () => {
  const build = await loadBuild();
  assert.throws(() => build.assertClassicScript('import x from "y";\n(() => {})();\n', "content.js"), /must not contain import or export/);
  assert.throws(() => build.assertClassicScript("export const a = 1;\n", "content.js"), /must not contain import or export/);
  build.assertClassicScript('(() => {\n  "use strict";\n})();\n', "content.js");
});

check("background: every host call that reaches the vault is behind a lockdown check in the same function, or inside the fill transaction", () => {
  const text = code(read("src/background.ts"));
  const pieces = text.split(/^(?:async )?function /m);
  let seen = 0;
  for (const piece of pieces) {
    if (/hostCall\(\s*"(fill|capture|matches|status)"/.test(piece)) {
      seen += 1;
      assert.equal(/requireOpen\(|guard\(|fillTransaction\(/.test(piece), true, piece.slice(0, 60));
    }
  }
  assert.equal(seen >= 3, true); // popupState, fillLogin, saveCaptured
});

// The order of a fill (engine before and after the host, the place re-read before delivery) is the core's fill transaction,
// and its own test in @rightkit/vault-extension-core proves that order. This app check proves the wiring: the transaction is
// handed the engine's confirmation and the browser's place, and every fill goes through it.
check("background: each fill runs through the core's fill transaction, whose ports read the engine, the tab and the page", () => {
  const text = code(read("src/background.ts"));
  assert.match(text, /const ports: FillPorts = \{\s*now,\s*confirm,\s*activeTab: requireActiveTab,\s*target: fillTarget,\s*describePage,\s*\};/);
  assert.match(text, /function requireOpen\(operation: Operation\): Promise<LockState> \{\s*return requireOpenFor\(ports, operation\);\s*\}/);
  const count = (where: string, pattern: RegExp): number => where.match(new RegExp(pattern, "g"))?.length ?? 0;
  // The host calls that yield a secret, and the login write, exist only as often as they are placed below.
  assert.equal(count(text, /hostCall\(\s*"fill"/), 1);
  assert.equal(count(text, /hostCall\(\s*"profile_fill"/), 2);
  assert.equal(count(text, /"profile_fill"/), 2);
  assert.equal(count(text, /"rp:fill"/), 1);
  const revealAsk = /untilApproved\(ports, "reveal", tabId, target, \(\) =>\s*hostCall\("profile_fill",/;
  const fills = [
    { name: "fillLogin", operation: "fill", ask: /^ask: \(target\) => hostCall\("fill",/ },
    { name: "fillCard", operation: "reveal", ask: revealAsk },
    { name: "fillAddress", operation: "reveal", ask: revealAsk },
  ];
  for (const fill of fills) {
    const body = between(text, `async function ${fill.name}(`, "\n}");
    assert.equal(count(body, /fillTransaction\(/), 1, fill.name);
    assert.equal(body.includes(`await fillTransaction(ports, tabId, "${fill.operation}", {`), true, fill.name);
    const ask = between(body, "\n    ask:", "\n    check:").trimStart();
    const deliver = between(body, "\n    deliver:", "\n  });");
    // The one host call of a fill is the transaction's ask, and the one page write is its delivery.
    assert.equal(count(body, /hostCall\(/), 1, fill.name);
    assert.match(ask, fill.ask, fill.name);
    if (fill.name === "fillLogin") {
      assert.equal(count(body, /tabs\.sendMessage\(/), 1);
      assert.equal(count(deliver, /tabs\.sendMessage\(/), 1);
      assert.equal(count(deliver, /"rp:fill"/), 1);
      assert.match(deliver, /\{\s*documentId:\s*target\.documentId\s*\}/);
    } else {
      assert.equal(count(body, /tabs\.sendMessage\(/), 0, fill.name);
      assert.equal(count(body, /\bdeliver\(tabId,/), 1, fill.name);
      assert.equal(count(deliver, /\bdeliver\(tabId, target, plan\)/), 1, fill.name);
    }
  }
});

check("background: a capture is kept only after the lockdown check, and only from the top frame content script", () => {
  const text = code(read("src/background.ts"));
  const start = text.indexOf('case "rp:captured"');
  const body = text.slice(start, text.indexOf("default:", start));
  assert.equal(body.indexOf("fromTopFrameContent(sender)") >= 0, true);
  assert.equal(body.indexOf('requireOpen("capture")') > body.indexOf("fromTopFrameContent(sender)"), true);
  assert.equal(body.indexOf("pending.set(") > body.indexOf('requireOpen("capture")'), true);
});

check("background: the fill message names the document, never a frame id beside it (Chromium refuses both)", () => {
  const text = code(read("src/background.ts"));
  // Every message that carries a value: the shared writer here, and the login write in the fill test above.
  const writer = between(text, "async function deliver(", "\n}");
  assert.match(writer, /"rp:write"[\s\S]*\{\s*documentId:\s*target\.documentId\s*\}/);
  assert.equal(/documentId:\s*\w+\.documentId\s*,\s*frameId/.test(text), false);
});

check("native host manifests: this extension's own ids, one family each, the path left to the installer", () => {
  const chromium = JSON.parse(read("native-host-manifests/com.rightpass.vault.json")) as Record<string, unknown>;
  const firefox = JSON.parse(read("native-host-manifests/com.rightpass.vault.firefox.json")) as Record<string, unknown>;
  assert.equal(chromium.name, "com.rightpass.vault");
  assert.equal(firefox.name, "com.rightpass.vault");
  assert.match(String(chromium.path), /^__ABSOLUTE_PATH_TO_/);
  assert.match(String(firefox.path), /^__ABSOLUTE_PATH_TO_/);
  // Chromium names an extension by the first 16 bytes of the SHA-256 of its public key, written with the letters a to p.
  const digest = createHash("sha256").update(Buffer.from(String((manifest as { key?: unknown }).key), "base64")).digest("hex");
  const id = [...digest.slice(0, 32)].map((c) => String.fromCharCode(97 + Number.parseInt(c, 16))).join("");
  assert.deepEqual(chromium.allowed_origins, [`chrome-extension://${id}/`]);
  const gecko = (manifest.browser_specific_settings as { gecko: { id: string } }).gecko;
  assert.deepEqual(firefox.allowed_extensions, [gecko.id]);
  assert.equal("allowed_extensions" in chromium, false);
  assert.equal("allowed_origins" in firefox, false);
});
