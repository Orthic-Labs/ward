// The version and digest the window asks for must be those of the manifest the shell compiles in. If they differ, the
// receipt service refuses every declaration and nobody can accept the terms.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { assertLegalManifest, type LegalManifest, materialAcceptanceDigest } from "@rightkit/legal";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

test("the generated legal contract is the bundled manifest's", () => {
  const contract = read("../../src/generated/legal-contract.json");
  const manifest: LegalManifest = read("../../legal/legal-manifest.json");
  assert.equal(contract.acceptanceVersion, manifest.acceptanceVersion);
  assert.equal(contract.materialSha256, materialAcceptanceDigest(manifest));
});

// RightPass is Apache-2.0, so its manifest uses the open-source profile and carries no end-user agreement.
test("the bundled manifest is an open-source product's", () => {
  const manifest: LegalManifest = read("../../legal/legal-manifest.json");
  assertLegalManifest(manifest);
  assert.equal(manifest.profile, "oss");
  assert.ok(manifest.documents.every((document) => document.role !== "eula" && document.role !== "acceptable_use"));
});
