// The real extension check, run as a person or a release runs it, on a copy of this extension: the copy passes, and each
// unsafe change to it is refused. The extension in the repository is only read. The copies stay in the system's temp folder.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const CORE = "extension/node_modules/@rightkit/vault-extension-core";

const copy = realpathSync(mkdtempSync(join(tmpdir(), "ward-extension-")));
for (const path of [
  "extension/manifest.json",
  "extension/package.json",
  "extension/pnpm-lock.yaml",
  "extension/pnpm-workspace.yaml",
  "extension/tsconfig.json",
  "extension/tsconfig.build.json",
  "extension/native-host-manifests",
  "extension/scripts",
  "extension/src",
  "qa-e2e/extension",
  ...[16, 24, 32, 48, 128].map(size => `extension/icon${size}.png`),
]) {
  cpSync(join(REPO, path), join(copy, path), { recursive: true });
}
let tscBin = join(REPO, "extension/node_modules/typescript/bin/tsc");
if (existsSync(join(REPO, CORE)) && existsSync(tscBin)) {
  cpSync(realpathSync(join(REPO, CORE)), join(copy, CORE), { recursive: true });
} else {
  const installed = spawnSync("pnpm", ["--dir", join(copy, "extension"), "install", "--frozen-lockfile", "--ignore-scripts"], {
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  assert.equal(installed.status, 0, installed.stdout + installed.stderr);
  tscBin = join(copy, "extension/node_modules/typescript/bin/tsc");
}

function run(...args: string[]): { status: number | null; output: string } {
  // Without this variable a node test run inside a test run reports to the outer one and exits 0.
  const { NODE_TEST_CONTEXT: _outer, ...env } = process.env;
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { cwd: join(copy, "extension"), encoding: "utf8", env });
  return { status, output: stdout + stderr };
}

/** Runs `command` with one file of the copy changed, then puts the file back. */
function withChange(file: string, change: (text: string) => string, command: string[]): { status: number | null; output: string } {
  const path = join(copy, "extension", file);
  const before = readFileSync(path, "utf8");
  const after = change(before);
  assert.notEqual(after, before, `the change to ${file} changed nothing`);
  writeFileSync(path, after);
  try {
    return run(...command);
  } finally {
    writeFileSync(path, before);
  }
}

test("the extension check on a copy: the real build passes; inline script, a remote URL and code from a string are refused", () => {
  const compiled = run(tscBin, "-p", join(copy, "extension/tsconfig.build.json"), "--outDir", join(copy, "extension/dist"));
  assert.equal(compiled.status, 0, compiled.output);
  const built = run("scripts/build.mjs");
  assert.equal(built.status, 0, built.output);
  const check = ["scripts/build.mjs", "--check"];
  assert.equal(run(...check).status, 0);
  for (const [file, change, reason] of [
    ["dist/popup.html", (text: string) => text.replace("</body>", "<script>go()</script></body>"), /inline script in popup\.html/],
    ["dist/popup.html", (text: string) => text.replace("</body>", '<script src="https://cdn.example.test/a.js"></script></body>'), /remote URL in popup\.html/],
    ["dist/background.js", (text: string) => `${text}\nnew Function("return 1")();\n`, /dynamic code in the build: background\.js/],
    ["dist/manifest.json", broadenCaptureScript, /the manifest must inject only the capture script/],
  ] as const) {
    const refused = withChange(file, change, check);
    assert.equal(refused.status, 1, `${reason}: ${refused.output}`);
    assert.match(refused.output, reason);
  }
  assert.equal(run(...check).status, 0, "the restored copy passes again");
});

function broadenCaptureScript(text: string): string {
  const manifest = JSON.parse(text) as { content_scripts?: Record<string, unknown>[] };
  const scripts = manifest.content_scripts ?? [];
  return JSON.stringify({
    ...manifest,
    content_scripts: [
      ...scripts,
      { matches: ["<all_urls>"], js: ["extra.js"], all_frames: true, world: "MAIN" },
    ],
  });
}

test("the extension policy on a copy refuses broad permission, weakened CSP, or unsafe content script", () => {
  const policy = ["../qa-e2e/extension/policy.test.ts"];
  const allowed = run(...policy);
  assert.equal(allowed.status, 0, allowed.output);
  for (const permission of ["tabs", "alarms", "<all_urls>"]) {
    const refused = withChange("manifest.json", (text) => {
      const manifest = JSON.parse(text) as { permissions: string[] };
      return JSON.stringify({ ...manifest, permissions: [...manifest.permissions, permission] });
    }, policy);
    assert.notEqual(refused.status, 0, `${permission} was allowed`);
    assert.match(refused.output, /(?:✖|not ok).*exactly these permissions/);
  }
  const unsafeEval = withChange("manifest.json", (text) => {
    const manifest = JSON.parse(text) as { content_security_policy: { extension_pages: string } };
    return JSON.stringify({
      ...manifest,
      content_security_policy: {
        extension_pages: manifest.content_security_policy.extension_pages.replace("'wasm-unsafe-eval'", "'unsafe-eval'"),
      },
    });
  }, policy);
  assert.notEqual(unsafeEval.status, 0, "unsafe-eval CSP was allowed");
  assert.match(unsafeEval.output, /(?:✖|not ok).*strict extension CSP/);

  const widened = withChange("manifest.json", broadenCaptureScript, policy);
  assert.notEqual(widened.status, 0, "extra/MAIN-world content script was allowed");
  assert.match(widened.output, /(?:✖|not ok).*gesture only, or one static script/);
});
