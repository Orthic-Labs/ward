// Bundles the Cloudflare Pages setup relay Function into a deterministic Advanced Mode
// `_worker.js` asset during `vite build`, so `sealStaticBundle` records its exact SHA-256
// in `build-manifest.json` and `deploy-web.yml` publishes the CI-verified artifact directly.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const DEFAULT_ENTRY = fileURLToPath(new URL("./pages-worker-entry.ts", import.meta.url));
const WEB_ROOT = fileURLToPath(new URL("..", import.meta.url));

/**
 * Compiles `entryPath` into a self-contained ESM `_worker.js` string routing `/api/cf-setup/*`
 * to the setup relay and delegating all other requests to `env.ASSETS.fetch`.
 */
export async function buildPagesWorkerCode({ entryPath = DEFAULT_ENTRY } = {}) {
  const absEntry = path.resolve(entryPath);
  const result = await build({
    configFile: false,
    root: WEB_ROOT,
    logLevel: "silent",
    resolve: {
      conditions: ["worker", "browser", "module", "default"],
    },
    build: {
      write: false,
      target: "es2022",
      minify: true,
      sourcemap: false,
      emptyOutDir: false,
      lib: {
        entry: absEntry,
        formats: ["es"],
        fileName: () => "_worker.js",
      },
      rollupOptions: {
        output: {
          codeSplitting: false,
        },
      },
    },
  });

  const outputs = Array.isArray(result) ? result : [result];
  for (const output of outputs) {
    if ("output" in output) {
      const chunk = output.output.find((item) => item.type === "chunk" && item.fileName === "_worker.js");
      if (chunk && chunk.type === "chunk") {
        return chunk.code;
      }
    }
  }
  throw new Error("pages-function: Vite did not emit _worker.js chunk");
}

/**
 * Vite build plugin that compiles the setup relay and emits `dist/_worker.js` before
 * `staticSitePlugin` seals `build-manifest.json`.
 */
export function pagesFunctionPlugin(options = {}) {
  return {
    name: "ward-pages-function-bundle",
    apply: "build",
    async generateBundle() {
      const code = await buildPagesWorkerCode(options);
      this.emitFile({ type: "asset", fileName: "_worker.js", source: code });
    },
  };
}
