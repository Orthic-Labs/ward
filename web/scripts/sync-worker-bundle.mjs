#!/usr/bin/env node
// Packages the published `@rightkit/cloudflare-workers` `vault-sync` Worker bundle (or an explicit local
// directory override) into `dist/sync-worker/` with build-time SHA-256 integrity verification, and exposes
// `virtual:sync-worker-hashes` so expected part SHA-256 digests are baked directly into the SRI-protected
// page bundle (not trusted solely from the fetched `bundle.json`).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const HEX_64 = /^[0-9a-f]{64}$/;
const sha256Hex = (bytes) => createHash("sha256").update(bytes).digest("hex");

function contentTypeFor(fileName) {
  if (fileName.endsWith(".wasm")) return "application/wasm";
  if (fileName.endsWith(".js") || fileName.endsWith(".mjs")) return "application/javascript+module";
  return null;
}

/**
 * Copies every `.js`/`.mjs`/`.wasm` module part from `buildDir` into `outDir` and writes a deterministic
 * `bundle.json` containing each part's content type, URL path, and lowercase hex SHA-256 digest.
 */
export function packageSyncWorkerBuild({ buildDir, outDir, mainModule = "index.js", compatibilityDate = "2026-04-01" }) {
  const entries = readdirSync(buildDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && contentTypeFor(entry.name) !== null)
    .map((entry) => entry.name)
    .sort();
  if (!entries.includes(mainModule)) {
    throw new Error(`sync-worker: main module ${mainModule} not found in ${buildDir}`);
  }
  mkdirSync(outDir, { recursive: true });
  const parts = entries.map((name) => {
    const contentType = contentTypeFor(name);
    const bytes = readFileSync(path.join(buildDir, name));
    writeFileSync(path.join(outDir, name), bytes);
    return {
      name,
      contentType,
      path: `/sync-worker/${name}`,
      sha256: sha256Hex(bytes),
    };
  });
  const manifest = {
    schema: 1,
    mainModule,
    compatibilityDate,
    parts,
  };
  writeFileSync(path.join(outDir, "bundle.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

const VIRTUAL_ID = "virtual:sync-worker-hashes";
const RESOLVED_VIRTUAL_ID = "\0virtual:sync-worker-hashes";

function readVerifiedLocalDir(dir) {
  const manifestPath = path.join(dir, "bundle.json");
  if (!existsSync(manifestPath)) return null;
  const rawManifest = readFileSync(manifestPath, "utf8");
  const manifest = JSON.parse(rawManifest);
  if (!manifest?.mainModule || !Array.isArray(manifest.parts) || manifest.parts.length === 0) {
    throw new Error("sync-worker: bundle.json is missing mainModule or parts");
  }
  const files = [];
  const hashes = {};
  for (const part of manifest.parts) {
    if (!HEX_64.test(String(part.sha256 ?? ""))) {
      throw new Error(`sync-worker: invalid sha256 for ${part.name}`);
    }
    const filePath = path.join(dir, part.name);
    const bytes = readFileSync(filePath);
    const actual = sha256Hex(bytes);
    if (actual !== part.sha256) {
      throw new Error(`sync-worker: sha256 mismatch for ${part.name} (expected ${part.sha256}, got ${actual})`);
    }
    files.push({ name: part.name, bytes });
    hashes[part.name] = actual;
  }
  return { rawManifest, files, hashes };
}

function readVerifiedPackageWorker(workerKey) {
  const require = createRequire(import.meta.url);
  const manifestPath = require.resolve("@rightkit/cloudflare-workers/manifest.json");
  const distDir = path.dirname(manifestPath);
  const pkgManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const worker = pkgManifest?.workers?.[workerKey];
  if (!worker || !worker.main_module || !worker.compatibility_date || !Array.isArray(worker.files) || worker.files.length === 0) {
    throw new Error(`sync-worker: @rightkit/cloudflare-workers manifest is missing worker ${JSON.stringify(workerKey)}`);
  }
  const workerDir = path.join(distDir, workerKey);
  const files = [];
  const hashes = {};
  const parts = [];
  for (const entry of worker.files) {
    const relPath = String(entry.path ?? "").replace(/\\/g, "/");
    if (!relPath || relPath.startsWith("/") || relPath.includes("..")) {
      throw new Error(`sync-worker: unsafe module path ${JSON.stringify(entry.path)}`);
    }
    if (!HEX_64.test(String(entry.sha256 ?? ""))) {
      throw new Error(`sync-worker: invalid sha256 for ${relPath}`);
    }
    const bytes = readFileSync(path.join(workerDir, relPath));
    const actual = sha256Hex(bytes);
    if (actual !== entry.sha256) {
      throw new Error(`sync-worker: sha256 mismatch for ${relPath} (expected ${entry.sha256}, got ${actual})`);
    }
    files.push({ name: relPath, bytes });
    hashes[relPath] = actual;
    parts.push({
      name: relPath,
      contentType: entry.content_type,
      path: `/sync-worker/${relPath}`,
      sha256: actual,
    });
  }
  const bundleManifest = {
    schema: 1,
    package: pkgManifest.name,
    version: pkgManifest.version,
    mainModule: worker.main_module,
    compatibilityDate: worker.compatibility_date,
    parts,
  };
  return {
    rawManifest: `${JSON.stringify(bundleManifest, null, 2)}\n`,
    files,
    hashes,
  };
}

function loadVerifiedBundle({ dir, workerKey = "vault-sync" } = {}) {
  if (dir && existsSync(path.join(dir, "bundle.json"))) {
    return readVerifiedLocalDir(dir);
  }
  return readVerifiedPackageWorker(workerKey);
}

/**
 * Vite plugin that:
 * 1. Exposes `virtual:sync-worker-hashes` so expected part SHA-256 hashes are baked directly into the
 *    SRI-protected page bundle (not trusted solely from the fetched `bundle.json`).
 * 2. Emits `sync-worker/*` and `sync-worker/bundle.json` into `dist/` during build so `sealStaticBundle`
 *    seals them into `build-manifest.json`.
 */
export function syncWorkerBundlePlugin(options = {}) {
  return {
    name: "ward-sync-worker-bundle",
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_VIRTUAL_ID;
      return null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return null;
      const verified = loadVerifiedBundle(options);
      return `export const EXPECTED_SYNC_WORKER_HASHES = Object.freeze(${JSON.stringify(verified.hashes)});\n`;
    },
    generateBundle() {
      const verified = loadVerifiedBundle(options);
      for (const file of verified.files) {
        this.emitFile({ type: "asset", fileName: `sync-worker/${file.name}`, source: file.bytes });
      }
      this.emitFile({ type: "asset", fileName: "sync-worker/bundle.json", source: verified.rawManifest });
    },
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  let from = "";
  let out = "";
  let compat = "2026-04-01";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--from" && args[i + 1]) from = args[++i];
    else if (args[i] === "--out" && args[i + 1]) out = args[++i];
    else if (args[i] === "--compatibility-date" && args[i + 1]) compat = args[++i];
  }
  if (!from || !out) {
    console.error("usage: node sync-worker-bundle.mjs --from <worker-build-dir> --out <out-dir> [--compatibility-date YYYY-MM-DD]");
    process.exit(2);
  }
  const manifest = packageSyncWorkerBuild({ buildDir: path.resolve(from), outDir: path.resolve(out), compatibilityDate: compat });
  console.log(`packaged ${manifest.parts.length} worker parts into ${out}/bundle.json`);
}
