import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { packageSyncWorkerBuild, syncWorkerBundlePlugin } from "./sync-worker-bundle.mjs";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

test("syncWorkerBundlePlugin loads @rightkit/cloudflare-workers vault-sync with verified hashes", () => {
  const plugin = syncWorkerBundlePlugin({ workerKey: "vault-sync" });
  const resolved = plugin.resolveId("virtual:sync-worker-hashes");
  assert.ok(resolved);
  const code = plugin.load(resolved);
  assert.match(code, /^export const EXPECTED_SYNC_WORKER_HASHES = Object\.freeze\(/);

  const emitted = [];
  plugin.generateBundle.call({ emitFile: (file) => emitted.push(file) });
  const manifestAsset = emitted.find((f) => f.fileName === "sync-worker/bundle.json");
  assert.ok(manifestAsset, "must emit sync-worker/bundle.json");

  const manifest = JSON.parse(manifestAsset.source);
  assert.equal(manifest.package, "@rightkit/cloudflare-workers");
  assert.equal(manifest.mainModule, "index.js");
  assert.ok(manifest.parts.some((p) => p.name === "index_bg.wasm" && p.contentType === "application/wasm"));
  assert.ok(manifest.parts.some((p) => p.name === "worker/shim.mjs"));

  for (const part of manifest.parts) {
    const asset = emitted.find((f) => f.fileName === `sync-worker/${part.name}`);
    assert.ok(asset, `missing emitted asset for ${part.name}`);
    assert.equal(sha256(asset.source), part.sha256);
    assert.ok(code.includes(`"${part.name}":"${part.sha256}"`));
  }
});

test("syncWorkerBundlePlugin refuses a tampered file in a local bundle directory", () => {
  const src = mkdtempSync(path.join(tmpdir(), "ward-worker-src-"));
  const out = mkdtempSync(path.join(tmpdir(), "ward-worker-out-"));
  try {
    writeFileSync(path.join(src, "index.js"), "export default {};\n");
    writeFileSync(path.join(src, "index_bg.wasm"), Buffer.from([0, 97, 115, 109]));
    packageSyncWorkerBuild({ buildDir: src, outDir: out });
    writeFileSync(path.join(out, "index.js"), "export default { tampered: true };\n");

    const plugin = syncWorkerBundlePlugin({ dir: out });
    assert.throws(() => plugin.load(plugin.resolveId("virtual:sync-worker-hashes")), /sha256 mismatch/);
  } finally {
    rmSync(src, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  }
});
