#!/usr/bin/env node
// Deterministic regression checks for Ward's frozen register (`regressions.json`).
// Zero external dependencies so every check runs identically in clean `legion regression replay`
// checkouts (no node_modules, no .git) and in Gate / CI preflight.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

function walkSwift(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkSwift(full, out);
    else if (entry.isFile() && entry.name.endsWith(".swift")) out.push(full);
  }
  return out;
}

function vaultUiDelegatesFiltering() {
  const pkg = JSON.parse(read("web/package.json"));
  const ver = String(pkg.dependencies?.["@rightkit/vault-ui"] ?? "");
  const m = ver.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return false;
  return Number(m[1]) > 0 || Number(m[2]) >= 3;
}

test("R1: Web Vault root CSP connect-src includes 'self' for same-origin WASM fetch", () => {
  const vite = read("web/vite.config.ts");
  const connects = [...vite.matchAll(/connect\s*:\s*\[([^\]]*)\]/g)].map((m) => m[1]);
  assert.ok(
    connects.length > 0 && connects.every((list) => list.includes("'self'")),
    "R1: root connect-src omits 'self' for same-origin WASM fetch",
  );
  console.log("PASS R1");
});

test("R2: TestWeb policy refusal temp dir copies web/scripts imported by vite.config.ts", () => {
  const vite = read("web/vite.config.ts");
  const goTest = read("qa-e2e/go/checks/web_test.go");
  if (/from\s+["']\.\/scripts\//.test(vite)) {
    const idx = goTest.indexOf("TestWebAPolicyValueThatWouldAddARuleStopsTheBuild");
    assert.ok(idx >= 0, "R2: TestWebAPolicyValueThatWouldAddARuleStopsTheBuild missing");
    const fnBody = goTest.slice(idx, idx + 2500);
    assert.ok(
      /copyTree\([^)]*"scripts"/.test(fnBody),
      "R2: TestWeb temp dir omits web/scripts imported by vite.config.ts",
    );
  }
  console.log("PASS R2");
});

test("R3: extension-policy guards policy.test.ts import when extension/node_modules is absent", () => {
  const runTs = read("qa-e2e/extension/run.ts");
  const unguardedStaticImport = /^\s*import\s+["']\.\/policy\.test\.ts["']/m.test(runTs);
  assert.ok(
    !unguardedStaticImport && /existsSync/.test(runTs),
    "R3: extension-policy imports policy.test.ts unconditionally at top level",
  );
  console.log("PASS R3");
});

test("R4: desktop tauri.conf.json disables assetProtocol and excludes asset: CSP", () => {
  const conf = JSON.parse(read("src-tauri/tauri.conf.json"));
  const sec = conf.app?.security ?? {};
  const csp = String(sec.csp ?? "");
  assert.ok(
    sec.assetProtocol?.enable !== true && !/\basset:/.test(csp) && !csp.includes("asset.localhost"),
    "R4: tauri.conf.json enables assetProtocol or asset: CSP",
  );
  console.log("PASS R4");
});

test("R5: desktop capabilities/default.json does not grant wildcard core:default", () => {
  const cap = JSON.parse(read("src-tauri/capabilities/default.json"));
  const perms = Array.isArray(cap.permissions) ? cap.permissions : [];
  assert.ok(
    !perms.includes("core:default"),
    "R5: capabilities/default.json grants wildcard core:default",
  );
  console.log("PASS R5");
});

test("R6: Web Vault ItemView excludes passkey_record from plain revealable secrets", () => {
  const itemView = read("web/src/ui/ItemView.tsx");
  const seedMatch = itemView.match(/const\s+SEED_FIELDS\s*=\s*\[([^\]]*)\]/);
  if (seedMatch) {
    assert.ok(
      seedMatch[1].includes("passkey_record"),
      "R6: ItemView SEED_FIELDS omits passkey_record",
    );
  } else {
    assert.ok(
      /shownSecrets\(\s*item\.secretFields\s*,\s*\[\s*\]\s*\)/.test(itemView) && vaultUiDelegatesFiltering(),
      "R6: ItemView SEED_FIELDS omits passkey_record",
    );
  }
  console.log("PASS R6");
});

test("R7: Web Vault ItemView excludes attachment.* encryption keys from reveal/copy rows", () => {
  const itemView = read("web/src/ui/ItemView.tsx");
  const usesLocalSeeds = /const\s+SEED_FIELDS\s*=/.test(itemView);
  if (usesLocalSeeds) {
    assert.ok(
      /startsWith\(\s*["']attachment\.["']\s*\)/.test(itemView),
      "R7: ItemView does not filter attachment.* keys from shown secrets",
    );
  } else {
    assert.ok(
      /shownSecrets\(\s*item\.secretFields\s*,\s*\[\s*\]\s*\)/.test(itemView) && vaultUiDelegatesFiltering(),
      "R7: ItemView does not filter attachment.* keys from shown secrets",
    );
  }
  console.log("PASS R7");
});

test("R8: Web Vault search input calls pane.clearError() when typing a new search", () => {
  // Whichever screen holds the search box: the check follows the box, not a file name.
  const screens = readdirSync(join(ROOT, "web/src/ui")).filter((name) => name.endsWith(".tsx"));
  const line = screens
    .flatMap((name) => read(`web/src/ui/${name}`).split("\n"))
    .find((l) => l.includes('data-testid="vault-search"')) ?? "";
  assert.ok(
    line.includes("pane.clearError()"),
    "R8: vault-search onChange does not call pane.clearError()",
  );
  console.log("PASS R8");
});

test("R9: desktop engine_call / shell commands are restricted to TRUSTED_WINDOWS", () => {
  const libRs = read("src-tauri/src/lib.rs");
  const hasOwnEngineCall = /fn\s+engine_call\s*\(/.test(libRs);
  if (hasOwnEngineCall) {
    const idx = libRs.indexOf("fn engine_call");
    const body = libRs.slice(idx, idx + 600);
    assert.ok(
      body.includes("TRUSTED_WINDOWS.contains"),
      "R9: engine_call is not restricted to TRUSTED_WINDOWS",
    );
  } else {
    const servicesRs = read("src-tauri/src/services.rs");
    assert.ok(
      libRs.includes("rightkit_tauri_shell::handler![]") &&
        servicesRs.includes("ServiceTrust::for_labels(TRUSTED_WINDOWS)") &&
        servicesRs.includes(".guard_shell_commands(trust())"),
      "R9: engine_call is not restricted to TRUSTED_WINDOWS",
    );
  }
  console.log("PASS R9");
});

test("R10: desktop waits >=30s for slow engine start and UnlockView keeps typed input on refusal", () => {
  const libRs = read("src-tauri/src/lib.rs");
  const unlockTsx = read("src/views/UnlockView.tsx");
  const waitMatch = libRs.match(/with_ready_wait\(\s*Duration::from_secs\(\s*(\d+)\s*\)\s*\)/);
  const readyWaitOk = waitMatch !== null && Number(waitMatch[1]) >= 30;
  const keepTypedOk = /keepTypedOnFailure\s*:\s*true/.test(unlockTsx);
  assert.ok(
    readyWaitOk && keepTypedOk,
    "R10: missing 30s ready_wait or keepTypedOnFailure: true",
  );
  console.log("PASS R10");
});

test("R11: desktop exit handler does not silently discard clipboard clear errors", () => {
  const libRs = read("src-tauri/src/lib.rs");
  assert.ok(
    !/let\s+_\s*=\s*[^\n;]*clear_if_unchanged/.test(libRs),
    "R11: exit handler silently discards clear_if_unchanged error",
  );
  console.log("PASS R11");
});

test("R12: Apple AutoFill provider has no stale .rightPass symbols or .rpv vault filenames", () => {
  const files = [
    ...walkSwift(join(ROOT, "apple/Sources")),
    ...walkSwift(join(ROOT, "apple/Extension")),
  ];
  assert.ok(files.length > 0, "R12: no Apple Swift files found");
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    assert.ok(
      !/\.rightPass\b/.test(text) && !/\bstatic\s+let\s+rightPass\b/.test(text) && !text.includes("autofill-vault.rpv"),
      `R12: stale .rightPass symbol or .rpv filename in Apple provider (${file})`,
    );
  }
  console.log("PASS R12");
});
