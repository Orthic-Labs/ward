// After `tsc -p tsconfig.build.json`: hands the core's build step this extension's file names. The vendoring, the page
// rules, the refusals and the built-folder check are @rightkit/vault-extension-core's. `--check` only checks dist/.
import { cpSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildExtension, checkExtensionDist } from "@rightkit/vault-extension-core/build";

// The policy test reaches the core through here: it lives outside this package's folder.
export { codeOnly, extensionPolicy } from "@rightkit/vault-extension-core/build";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Firefox and Safari take the same files as Chromium; only the manifest differs. Safari's folder is what
// `xcrun safari-web-extension-converter` reads. The Firefox id is the one the Firefox native host manifest allows.
export function browserManifest(chromium, browser, geckoId) {
  const manifest = structuredClone(chromium);
  delete manifest.key;
  delete manifest.minimum_chrome_version;
  if (browser === "firefox") {
    manifest.background = { scripts: [chromium.background.service_worker], type: "module" };
    manifest.browser_specific_settings = { gecko: { id: geckoId } };
  }
  return manifest;
}

function variant(browser, checkOnly) {
  const json = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
  const [geckoId] = json("native-host-manifests/com.orthiclabs.ward.vault.firefox.json").allowed_extensions;
  const expected = browserManifest(json("dist/manifest.json"), browser, geckoId);
  const out = join(root, `dist-${browser}`);
  if (!checkOnly) {
    rmSync(out, { recursive: true, force: true });
    cpSync(join(root, "dist"), out, { recursive: true });
    writeFileSync(join(out, "manifest.json"), `${JSON.stringify(expected, null, 2)}\n`);
  }
  if (JSON.stringify(json(`dist-${browser}/manifest.json`)) !== JSON.stringify(expected)) {
    throw new Error(`dist-${browser}/manifest.json is stale`);
  }
  if (!expected.content_security_policy.extension_pages.includes("'wasm-unsafe-eval'")) {
    throw new Error(`the ${browser} policy does not let the core's WebAssembly compile`);
  }
}

function run(checkOnly) {
  if (!checkOnly) {
    buildExtension({
      root,
      assets: ["manifest.json", "src/popup.html", "src/popup.css", ...[16, 24, 32, 48, 128].map(size => `icon${size}.png`)],
      modules: ["background.js", "popup.js"],
      contentScript: "content.js",
      // Named in the manifest and also injected on a fill, so it keeps its names to itself.
      alsoInjected: true,
      files: ["popup.js", "popup.css"],
    });
  }
  checkExtensionDist(join(root, "dist"), { serviceWorker: "background.js", popupPage: "popup.html", gestureContentScript: "content.js", captureContentScript: "content.js" });
  for (const browser of ["firefox", "safari"]) variant(browser, checkOnly);
  console.log(checkOnly ? "extension check ok" : "extension build ok");
}

// Real paths on both sides: Node resolves symlinks in the module URL, so a symlinked path must still build.
if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    run(process.argv.includes("--check"));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
