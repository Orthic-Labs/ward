// After `tsc -p tsconfig.build.json`: puts the manifest and the popup page beside the compiled scripts in dist/, vendors the
// built @rightkit/vault-extension-core beside the background (a browser cannot resolve a bare package name), and refuses a
// dist that would not load. Node built-ins only. The extension is the contents of dist/ and nothing else.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CORE = "@rightkit/vault-extension-core";
const VENDOR_DIR = "vendor/rightkit-vault-extension-core";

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
  console.error(`${CORE} has no built index.js in ${coreDist}`);
  process.exit(1);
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
  console.error(`dist is missing: ${missing.join(", ")}`);
  process.exit(1);
}
if (/from\s+["']@/.test(readFileSync(backgroundPath, "utf8"))) {
  console.error("background.js still names a bare package; a browser cannot load it");
  process.exit(1);
}

// A content script is a classic script: an import or an export would stop it loading.
for (const entry of manifest.content_scripts) {
  for (const file of entry.js) {
    const text = readFileSync(join(dist, file), "utf8");
    if (/^\s*(import|export)\s/m.test(text)) {
      console.error(`${file} is a content script and must not contain import or export`);
      process.exit(1);
    }
  }
}
console.log("extension build ok");
