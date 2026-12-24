// The real web vault checks, run as a release runs them, on copies: the built site passes, and each unsafe change to it is
// refused; a policy value that would add a rule stops the build. `pnpm run build:release` makes the site first. The
// repository's own files are only read. The copy of the site stays in the system's temp folder, the copy of the build
// settings in web/.cache.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("../../web/", import.meta.url));
interface Manifest {
  files: { path: string; bytes: number; sha256: string }[];
}

function run(cwd: string, ...args: string[]): { status: number | null; output: string } {
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { cwd, encoding: "utf8" });
  return { status, output: stdout + stderr };
}

test("the site check on a copy of the built site: it passes; a changed, unlisted or missing file and foreign or inline script are refused", () => {
  assert.ok(existsSync(join(WEB, "dist/build-manifest.json")), "no built site: run `pnpm run build:release` in web/ first");
  const folder = mkdtempSync(join(tmpdir(), "rightpass-web-"));
  const dist = join(folder, "dist"), aside = join(folder, "aside");
  cpSync(join(WEB, "dist"), dist, { recursive: true });
  const check = () => run(folder, join(WEB, "node_modules/@rightkit/release/web-dist-check.mjs"), "--dist", dist);
  const refused = (reason: RegExp) => {
    const { status, output } = check();
    assert.notEqual(status, 0, `accepted, expected ${reason}`);
    assert.match(output, reason);
  };
  const passes = () => {
    const { status, output } = check();
    assert.equal(status, 0, output);
  };
  passes();

  const manifestPath = join(dist, "build-manifest.json"), manifest = readFileSync(manifestPath, "utf8");
  const script = (JSON.parse(manifest) as Manifest).files.find((file) => file.path.endsWith(".js"));
  assert.ok(script, "the built site lists no script");
  const scriptPath = join(dist, script.path), code = readFileSync(scriptPath);
  writeFileSync(scriptPath, Buffer.concat([code, Buffer.from("\n")]));
  refused(/does not match the manifest/);
  writeFileSync(scriptPath, code);

  renameSync(scriptPath, aside);
  refused(/does not match the manifest/);
  renameSync(aside, scriptPath);

  const extra = join(dist, "extra.js");
  writeFileSync(extra, "go();\n");
  refused(/does not list exactly/);
  renameSync(extra, aside);
  passes();

  // The page is listed again with its new hash, so only the check of its content can refuse it.
  const pagePath = join(dist, "index.html"), page = readFileSync(pagePath, "utf8");
  for (const [tag, reason] of [
    ["<script>go()</script>", /inline script/],
    ['<script src="https://cdn.example.test/a.js"></script>', /third-party URL/],
  ] as const) {
    const changed = page.replace("</head>", `${tag}</head>`);
    assert.notEqual(changed, page);
    const listed = JSON.parse(manifest) as Manifest;
    const entry = listed.files.find((file) => file.path === "index.html");
    assert.ok(entry, "the built site does not list its page");
    entry.bytes = Buffer.byteLength(changed);
    entry.sha256 = createHash("sha256").update(changed).digest("hex");
    writeFileSync(pagePath, changed);
    writeFileSync(manifestPath, JSON.stringify(listed));
    refused(reason);
  }
  writeFileSync(pagePath, page);
  writeFileSync(manifestPath, manifest);
  passes();
});

test("the web build on a copy of its settings: a policy value that would add a rule stops it", () => {
  mkdirSync(join(WEB, ".cache"), { recursive: true });
  const folder = mkdtempSync(join(WEB, ".cache/refused-policy-"));
  after(() => rmSync(folder, { recursive: true, force: true }));
  copyFileSync(join(WEB, "package.json"), join(folder, "package.json"));
  const settings = readFileSync(join(WEB, "vite.config.ts"), "utf8");
  // A `;` in a value the app gives the policy would start another directive: the production list and the dev one.
  for (const [value, injected, reason] of [
    ["connect: [syncOrigin]", 'connect: ["https://a.example.test;sandbox"]', /csp: directives connect-src has a bad value/],
    ['devConnect: "ws://127.0.0.1:5191"', 'devConnect: "ws://127.0.0.1:5191;sandbox"', /csp: development\.prepend connect-src has a bad value/],
  ] as const) {
    const changed = settings.replace(value, injected);
    assert.notEqual(changed, settings, "the settings no longer hold the value this journey changes");
    writeFileSync(join(folder, "vite.config.ts"), changed);
    const { status, output } = run(folder, join(WEB, "node_modules/vite/bin/vite.js"), "build", "--config", join(folder, "vite.config.ts"));
    assert.notEqual(status, 0, output);
    assert.match(output, reason);
  }
  assert.equal(existsSync(join(folder, "dist")), false, "a refused build wrote a site");
});
