// `pnpm run test` in extension/ (or Gate preflight): node:test runs what this imports and sets the exit code.
// When extension/node_modules is absent (root-only CI checkout), refusals.test.ts installs into a temp copy and runs
// policy.test.ts against that exact untouched copy first, keeping the repository checkout read-only.
import { existsSync } from "node:fs";

const CORE = new URL("../../extension/node_modules/@rightkit/vault-extension-core/package.json", import.meta.url);
if (existsSync(CORE)) {
  await import("./policy.test.ts");
}
await import("./refusals.test.ts");
