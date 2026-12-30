import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkStaticDist } from "./web-dist-check.mjs";

/** A made-up sealed dist whose manifest lists exactly its files. */
function sealed() {
  const dist = mkdtempSync(path.join(tmpdir(), "dist-"));
  const content = {
    "index.html": '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'self\'">',
    _headers: "/*\n  Content-Security-Policy: frame-ancestors 'none'\n",
  };
  const files = Object.entries(content).map(([name, text]) => {
    writeFileSync(path.join(dist, name), text);
    return { path: name, sha256: createHash("sha256").update(text).digest("hex"), bytes: Buffer.byteLength(text) };
  });
  writeFileSync(path.join(dist, "build-manifest.json"), JSON.stringify({ files }));
  return dist;
}

test("a file named after the manifest is still an unlisted file", () => {
  for (const name of ["build-manifest.json.js", "nested/build-manifest.json", "nested/build-manifest.json.sha256"]) {
    const dist = sealed();
    checkStaticDist(dist);
    // The sidecar that run wrote is allowed on the next one.
    checkStaticDist(dist);
    mkdirSync(path.join(dist, path.dirname(name)), { recursive: true });
    writeFileSync(path.join(dist, name), "extra");
    assert.throws(() => checkStaticDist(dist), new RegExp(name.replaceAll(".", "\\.")), name);
  }
});
