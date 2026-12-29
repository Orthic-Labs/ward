import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { buildPagesWorkerCode } from "./pages-function-bundle.mjs";

test("buildPagesWorkerCode produces a self-contained deterministic _worker.js that enforces relay guards and delegates static assets", async () => {
  const code1 = await buildPagesWorkerCode();
  const code2 = await buildPagesWorkerCode();
  assert.equal(code1, code2, "compiled _worker.js must be byte-deterministic");
  assert.ok(code1.length > 500, "compiled _worker.js must bundle relay logic");
  assert.ok(!/\bfrom\s*["'][^"']+["']/.test(code1), "compiled _worker.js must have zero external imports");

  // Load the compiled worker module in-process and exercise its fetch() handler directly.
  const mod = await import(`data:text/javascript;base64,${Buffer.from(code1, "utf8").toString("base64")}`);
  const worker = mod.default;
  assert.equal(typeof worker?.fetch, "function");

  let assetCalls = 0;
  const env = {
    ASSETS: {
      fetch: async () => {
        assetCalls++;
        return new Response("static-ok", { status: 200 });
      },
    },
  };

  // Non-relay paths delegate straight to env.ASSETS.fetch.
  const staticRes = await worker.fetch(new Request("https://ward.orthiclabs.com/setup/"), env);
  assert.equal(staticRes.status, 200);
  assert.equal(await staticRes.text(), "static-ok");
  assert.equal(assetCalls, 1);

  // Relay path without Origin is refused 403 by the bundled relay.
  const noOrigin = await worker.fetch(new Request("https://ward.orthiclabs.com/api/cf-setup/user/tokens/verify"), env);
  assert.equal(noOrigin.status, 403);
  assert.equal(assetCalls, 1);

  // Relay path for removed /d1/.../query route is refused 403.
  const queryRes = await worker.fetch(
    new Request("https://ward.orthiclabs.com/api/cf-setup/accounts/00000000000000000000000000000000/d1/database/00000000-0000-0000-0000-000000000000/query", {
      method: "POST",
      headers: {
        Origin: "https://ward.orthiclabs.com",
        "Sec-Fetch-Site": "same-origin",
        Authorization: "Bearer probe",
      },
    }),
    env,
  );
  assert.equal(queryRes.status, 403);
});
