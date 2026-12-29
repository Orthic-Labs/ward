#!/usr/bin/env node
// The cases of version-2.json that a source check can see, run from the repository root. Each is `todo` until the lane
// named in the register fixes it: it reports and does not fail. Remove `todo` in the change that fixes it.
// R15, R16 and R17 are behaviour inside RightKit; a text check of Ward cannot see them, so they have journeys only.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const files = (dir, suffix) =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(suffix))
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"));

test("R13: web sign-in does not poll popup.closed", { todo: "P1.1, lane L1" }, () => {
  const sources = [...files("web/src", ".ts"), ...files("web/src", ".tsx")];
  assert.ok(sources.length > 0, "R13: no web sources found");
  assert.ok(!sources.some((text) => /popup\.closed/.test(text)), "R13: popup.closed is polled");
});

test("R14: the Apple app starts sync", { todo: "P4.1, lane L5" }, () => {
  const sources = files("apple/Sources", ".swift");
  assert.ok(sources.length > 0, "R14: no Apple sources found");
  // A coordinator is built by a caller, or something is told to sync. Either way, more than the declaration.
  const starts = sources.flatMap((text) => [...text.matchAll(/(?<!func )\bmakeSyncCoordinator\(|\.sync\(\)/g)]);
  assert.ok(starts.length > 0, "R14: nothing in the Apple app starts sync");
});
