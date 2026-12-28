#!/usr/bin/env node
// Packages a compiled Rust `rightkit-vault-sync-worker` build directory into `web/sync-worker/`
// with SHA-256 integrity hashes for every module part, and exposes a Vite build plugin that emits
// those files into `dist/sync-worker/` so `sealStaticBundle` includes them in `build-manifest.json`.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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
export function packageSyncWorkerBuild({ buildDir, outDir, mainModule = "index.js", compatibilityDate = "2026-01-01" }) {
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

function readVerifiedManifest(dir) {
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

/**
 * Vite plugin that:
 * 1. Exposes `virtual:sync-worker-hashes` so expected part SHA-256 hashes are baked directly into the
 *    SRI-protected page bundle (not trusted solely from the fetched `bundle.json`).
 * 2. Emits `sync-worker/*` and `sync-worker/bundle.json` into `dist/` during build so `sealStaticBundle`
 *    seals them into `build-manifest.json`.
 */
export function syncWorkerBundlePlugin({ dir }) {
  return {
    name: "ward-sync-worker-bundle",
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_VIRTUAL_ID;
      return null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return null;
      const verified = readVerifiedManifest(dir);
      const map = verified ? verified.hashes : null;
      return `export const EXPECTED_SYNC_WORKER_HASHES = Object.freeze(${JSON.stringify(map)});\n`;
    },
    generateBundle() {
      const verified = readVerifiedManifest(dir);
      if (!verified) return;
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
  let compat = "2026-01-01";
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
