#!/usr/bin/env node
// A CycloneDX 1.6 bill of materials for one Cargo workspace, from `cargo metadata` (its own parse of the lockfile).
//   cargo metadata --format-version 1 --locked --manifest-path <Cargo.toml> | node cargo-sbom.mjs <name> <version>
// No timestamp and no serial number, so the same lockfile gives the same bytes.
import { text } from "node:stream/consumers";
import process from "node:process";

const [name, version] = process.argv.slice(2);
if (!name || !version) {
  console.error("usage: cargo metadata ... | node cargo-sbom.mjs <name> <version>");
  process.exit(2);
}
const { packages, resolve } = JSON.parse(await text(process.stdin));
if (!resolve) throw new Error("cargo metadata has no resolved graph");
const ref = (p) => `pkg:cargo/${p.name}@${p.version}`;
const byId = new Map(packages.map((p) => [p.id, p]));
const components = packages
  .filter((p) => p.source !== null)
  .map((p) => ({
    type: "library",
    "bom-ref": ref(p),
    name: p.name,
    version: p.version,
    purl: ref(p),
    ...(p.license ? { licenses: [{ expression: p.license.replaceAll("/", " OR ") }] } : {}),
  }))
  .sort((a, b) => a.purl.localeCompare(b.purl));
const dependencies = resolve.nodes
  .map((node) => ({ ref: ref(byId.get(node.id)), dependsOn: node.dependencies.map((id) => ref(byId.get(id))).sort() }))
  .sort((a, b) => a.ref.localeCompare(b.ref));
const bom = {
  bomFormat: "CycloneDX",
  specVersion: "1.6",
  version: 1,
  metadata: { component: { type: "application", name, version } },
  components,
  dependencies,
};
process.stdout.write(`${JSON.stringify(bom, null, 2)}\n`);
