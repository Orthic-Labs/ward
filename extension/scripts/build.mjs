// After `tsc -p tsconfig.build.json`: hands the core's build step this extension's file names. The vendoring, the page
// rules, the refusals and the built-folder check are @rightkit/vault-extension-core's. `--check` only checks dist/.
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildExtension, checkExtensionDist } from "@rightkit/vault-extension-core/build";

// The policy test reaches the core through here: it lives outside this package's folder.
export { codeOnly, extensionPolicy } from "@rightkit/vault-extension-core/build";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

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
