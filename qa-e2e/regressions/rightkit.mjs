#!/usr/bin/env node
// Checks for the register of bugs that live in RightKit (`rightkit.json`). Run from the root of a RightKit checkout:
//   node <ward>/qa-e2e/regressions/rightkit.mjs
// Zero dependencies, so each runs in a bare checkout of the broken and the fixed revision.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (rel) => readFileSync(rel, "utf8");
const swift = "swift/RightKitSwift/Sources";

test("RK1: sign-out cannot be undone by an unlock or an enrolment started while it runs", () => {
  const lock = read(`${swift}/RightKitVaultProvider/VaultSessionLockController.swift`);
  for (const entry of ["func unlockWithBiometry", "func adoptEnrolledVault", "func enrolWithPassphrase"]) {
    const start = lock.indexOf(entry);
    assert.ok(start >= 0, `RK1: ${entry} is missing`);
    assert.ok(
      /guard signOutsPending == 0/.test(lock.slice(start, start + 400)),
      "RK1: an unlock or enrolment is accepted while a sign-out is pending",
    );
  }
});

test("RK2: Cloudflare OAuth scope names are dot-delimited", () => {
  const oauth = read(`${swift}/RightKitCloudProviders/CloudflareOAuth.swift`);
  assert.ok(!/"[a-z0-9_-]+:(read|write)"/.test(oauth), "RK2: a colon-delimited Cloudflare scope name");
});
