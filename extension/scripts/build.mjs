// After `tsc -p tsconfig.build.json`: puts the manifest and the popup page beside the compiled scripts in dist/, vendors the
// built @rightkit/vault-extension-core beside the background (a browser cannot resolve a bare package name), puts the core's
// page rules ahead of content.js, and refuses a dist that would not load. Node built-ins only. The extension is the contents
// of dist/ and nothing else. The helpers are exported for the policy test; importing this file runs no build.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CORE = "@rightkit/vault-extension-core";
const VENDOR_DIR = "vendor/rightkit-vault-extension-core";
const PAGE_RULES_SCRIPT = "content.js";
// The core's page.js exports these; the content script reaches them through `pageRules`.
const PAGE_RULE_NAMES = ["originOf", "submitTargetOf", "visibleToPerson", "capturedPassword", "startPageAgent"];

// The page rules as one classic-script const. page.js is an ES module of plain declarations: no import anywhere, and every
// export a function or a const, whose export keyword is stripped here.
export function pageRulesSource(pageJs) {
  if (/^[ \t]*import\b|\bimport\s*\(|\bimport\.meta\b/m.test(pageJs)) {
    throw new Error("the core's page.js imports at run time; the page rules must be self-contained");
  }
  for (const line of pageJs.match(/^[ \t]*export\b.*$/gm) ?? []) {
    if (!/^export (function|const) /.test(line)) {
      throw new Error("the core's page.js exports something other than a function or a const");
    }
  }
  const body = pageJs.replace(/^export (?=function |const )/gm, "");
  for (const name of PAGE_RULE_NAMES) {
    if (!new RegExp(`^(function|const) ${name}\\b`, "m").test(body)) {
      throw new Error(`the core's page.js does not define ${name}`);
    }
  }
  return `const pageRules = (() => {\n"use strict";\n${body}\nreturn { ${PAGE_RULE_NAMES.join(", ")} };\n})();\n`;
}

// A content script is a classic script: an import or an export would stop it loading.
export function assertClassicScript(text, file) {
  if (/^\s*(import|export)\s/m.test(text)) {
    throw new Error(`${file} is a content script and must not contain import or export`);
  }
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

function runBuild() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const dist = join(root, "dist");

  copyFileSync(join(root, "manifest.json"), join(dist, "manifest.json"));
  copyFileSync(join(root, "src", "popup.html"), join(dist, "popup.html"));
  copyFileSync(join(root, "src", "popup.css"), join(dist, "popup.css"));

  // The core's built files (plain ES modules, no runtime dependency) go beside the background, under the same names.
  const coreDist = dirname(fileURLToPath(import.meta.resolve(CORE)));
  const vendor = join(dist, VENDOR_DIR);
  mkdirSync(vendor, { recursive: true });
  const coreFiles = readdirSync(coreDist).filter((file) => file.endsWith(".js") && !file.endsWith(".test.js"));
  if (!coreFiles.includes("index.js")) {
    fail(`${CORE} has no built index.js in ${coreDist}`);
  }
  for (const file of coreFiles) copyFileSync(join(coreDist, file), join(vendor, file));

  // The background imports the core by its package name; in the extension that name becomes the vendored entry point.
  const backgroundPath = join(dist, "background.js");
  const background = readFileSync(backgroundPath, "utf8");
  const bareImport = new RegExp(`(["'])${CORE.replace(/[/@]/g, (c) => `\\${c}`)}\\1`, "g");
  writeFileSync(backgroundPath, background.replace(bareImport, `"./${VENDOR_DIR}/index.js"`));

  const manifest = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"));
  const referenced = [
    manifest.background.service_worker,
    ...manifest.background.scripts,
    ...manifest.content_scripts.flatMap((entry) => entry.js),
    manifest.action.default_popup,
    "popup.js",
    "popup.css",
    `${VENDOR_DIR}/index.js`,
  ];
  const missing = referenced.filter((file) => !existsSync(join(dist, file)));
  if (missing.length > 0) {
    fail(`dist is missing: ${missing.join(", ")}`);
  }
  if (/from\s+["']@/.test(readFileSync(backgroundPath, "utf8"))) {
    fail("background.js still names a bare package; a browser cannot load it");
  }

  // The page rules go ahead of the compiled content script, as one const, before the classic-script check below.
  const pagePath = join(coreDist, "page.js");
  if (!existsSync(pagePath)) {
    fail(`${CORE} has no built page.js in ${coreDist}`);
  }
  const contentPath = join(dist, PAGE_RULES_SCRIPT);
  const compiled = readFileSync(contentPath, "utf8");
  if (compiled.includes("const pageRules")) {
    fail(`${PAGE_RULES_SCRIPT} already holds pageRules`);
  }
  let rules;
  try {
    rules = pageRulesSource(readFileSync(pagePath, "utf8"));
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  writeFileSync(contentPath, rules + compiled);

  for (const entry of manifest.content_scripts) {
    for (const file of entry.js) {
      try {
        assertClassicScript(readFileSync(join(dist, file), "utf8"), file);
      } catch (error) {
        fail(error instanceof Error ? error.message : String(error));
      }
    }
  }
  console.log("extension build ok");
}

// Real paths on both sides: Node resolves symlinks in the module URL, so a symlinked path must still build.
if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runBuild();
}
