#!/usr/bin/env node
// Verifies a live HTTPS web vault deployment (local `.localhost` or Cloudflare) against a locally built
// `dist/build-manifest.json` and `dist/_headers`:
//   - Refuses non-https origins and redirects.
//   - Compares every file listed in `build-manifest.json` (except `_headers`, which hosts consume as header rules)
//     byte-for-byte via SHA-256 and byte length.
//   - Verifies every required security header on `/` matches `dist/_headers` verbatim (including CSP, Trusted Types,
//     frame-ancestors, COOP/COEP/CORP, HSTS, Permissions-Policy, Referrer-Policy, X-Content-Type-Options, X-Frame-Options).
//   - Verifies `.wasm` assets are served as `application/wasm` with immutable caching.
//   - Verifies served `index.html` carries SHA-384 `integrity` attributes and zero inline or third-party scripts.
//
// Usage:
//   node scripts/verify-live.mjs --origin https://vault.ward.localhost:8443 [--dist dist]
// For mkcert local CAs, set NODE_EXTRA_CA_CERTS="$(mkcert -CAROOT)/rootCA.pem".
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const REQUIRED_ROOT_HEADERS = [
  "content-security-policy",
  "strict-transport-security",
  "referrer-policy",
  "x-content-type-options",
  "x-frame-options",
  "cross-origin-opener-policy",
  "cross-origin-embedder-policy",
  "cross-origin-resource-policy",
  "permissions-policy",
  "cache-control",
];

function parseArgs(argv) {
  let origin = "";
  let dist = "dist";
  let checkRelay = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--origin" && argv[i + 1]) {
      origin = argv[++i];
    } else if (argv[i] === "--dist" && argv[i + 1]) {
      dist = argv[++i];
    } else if (argv[i] === "--check-relay") {
      checkRelay = true;
    } else {
      throw new Error(`Unexpected argument: ${argv[i]}`);
    }
  }
  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin)) {
    throw new Error("--origin must be a bare https origin, for example https://vault.ward.localhost:8443");
  }
  return { origin: origin.toLowerCase(), dist: path.resolve(dist), checkRelay };
}

function parseRootHeaders(headersText) {
  const map = new Map();
  let inRoot = false;
  for (const raw of headersText.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      inRoot = line.trim() === "/*";
      continue;
    }
    if (!inRoot) continue;
    const sep = line.indexOf(":");
    if (sep > 0) map.set(line.slice(0, sep).trim().toLowerCase(), line.slice(sep + 1).trim());
  }
  return map;
}

const sha256Hex = (bytes) => createHash("sha256").update(bytes).digest("hex");

const TRUSTED_TYPE_POLICY_NAME = /^[a-z][a-z0-9-]*$/;

function assertTrustedTypesPolicy(csp) {
  const directives = new Map();
  for (const part of csp.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const space = trimmed.indexOf(" ");
    const name = (space === -1 ? trimmed : trimmed.slice(0, space)).toLowerCase();
    const value = space === -1 ? "" : trimmed.slice(space + 1).trim();
    directives.set(name, value);
  }
  if (directives.get("require-trusted-types-for") !== "'script'") {
    throw new Error("Live Content-Security-Policy is missing require-trusted-types-for 'script'");
  }
  const tt = directives.get("trusted-types");
  if (!tt) {
    throw new Error("Live Content-Security-Policy is missing trusted-types directive");
  }
  if (tt === "'none'") return;
  const tokens = tt.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    throw new Error("Live Content-Security-Policy has an empty trusted-types directive");
  }
  for (const token of tokens) {
    if (token === "*" || token === "'allow-duplicates'" || token === "default" || !TRUSTED_TYPE_POLICY_NAME.test(token)) {
      throw new Error(`Live Content-Security-Policy has unsafe trusted-types token ${JSON.stringify(token)}`);
    }
  }
}

async function fetchStrict(url) {
  const res = await fetch(url, { redirect: "error", cache: "no-store" });
  if (res.status !== 200) throw new Error(`${url} returned HTTP ${res.status} (expected 200)`);
  return { headers: res.headers, bytes: new Uint8Array(await res.arrayBuffer()) };
}

async function main() {
  const { origin, dist, checkRelay } = parseArgs(process.argv.slice(2));
  const manifest = JSON.parse(readFileSync(path.join(dist, "build-manifest.json"), "utf8"));
  const expectedRootHeaders = parseRootHeaders(readFileSync(path.join(dist, "_headers"), "utf8"));

  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw new Error("build-manifest.json lists no files");
  }

  // 1. Check root headers on `/`.
  const root = await fetchStrict(`${origin}/`);
  for (const name of REQUIRED_ROOT_HEADERS) {
    const expected = expectedRootHeaders.get(name);
    if (!expected) throw new Error(`dist/_headers is missing required root header ${name}`);
    const actual = root.headers.get(name);
    if (actual !== expected) {
      throw new Error(`Header mismatch on / for ${name}:\n  expected: ${expected}\n  actual:   ${actual ?? "<missing>"}`);
    }
  }
  const rootCsp = root.headers.get("content-security-policy") ?? "";
  assertTrustedTypesPolicy(rootCsp);
  if (!rootCsp.includes("frame-ancestors 'none'")) {
    throw new Error("Live Content-Security-Policy is missing frame-ancestors 'none'");
  }
  if (rootCsp.includes("dash.cloudflare.com")) {
    throw new Error("Root vault route / must not permit dash.cloudflare.com in Content-Security-Policy");
  }

  // 1b. If setup/index.html is shipped, verify /setup/ carries the split CSP with dash.cloudflare.com.
  if (manifest.files.some((entry) => entry.path === "setup/index.html")) {
    const setup = await fetchStrict(`${origin}/setup/`);
    const setupCsp = setup.headers.get("content-security-policy") ?? "";
    assertTrustedTypesPolicy(setupCsp);
    if (!setupCsp.includes("frame-ancestors 'none'") || !setupCsp.includes("https://dash.cloudflare.com")) {
      throw new Error(`Setup route /setup/ CSP mismatch: ${setupCsp}`);
    }
  }

  // 1c. When checking a Cloudflare Pages deployment, prove `/api/cf-setup/*` is served by the Pages Function
  // and enforces same-origin, bearer auth, and the strict allowlist (no `/d1/.../query`, no `/secrets`).
  if (checkRelay) {
    const noOrigin = await fetch(`${origin}/api/cf-setup/user/tokens/verify`, { redirect: "error", cache: "no-store" });
    if (noOrigin.status !== 403) {
      throw new Error(`Relay same-origin guard returned HTTP ${noOrigin.status} (expected 403)`);
    }
    const sameOriginHeaders = { Origin: origin, "Sec-Fetch-Site": "same-origin" };
    const noAuth = await fetch(`${origin}/api/cf-setup/user/tokens/verify`, {
      headers: sameOriginHeaders,
      redirect: "error",
      cache: "no-store",
    });
    if (noAuth.status !== 401) {
      throw new Error(`Relay bearer-auth guard returned HTTP ${noAuth.status} (expected 401)`);
    }
    const authHeaders = { ...sameOriginHeaders, Authorization: "Bearer probe-token-never-forwarded" };
    for (const [method, blockedPath] of [
      ["POST", "/api/cf-setup/accounts/00000000000000000000000000000000/d1/database/00000000-0000-0000-0000-000000000000/query"],
      ["PUT", "/api/cf-setup/accounts/00000000000000000000000000000000/workers/scripts/ward-sync/secrets"],
    ]) {
      const res = await fetch(`${origin}${blockedPath}`, {
        method,
        headers: authHeaders,
        redirect: "error",
        cache: "no-store",
      });
      if (res.status !== 403) {
        throw new Error(`Relay blocked route ${method} ${blockedPath} returned HTTP ${res.status} (expected 403)`);
      }
    }
  }

  // 2. Check every published asset in `build-manifest.json`.
  // Skip `_headers` and `_worker.js`: Cloudflare Pages consumes them as deployment metadata/Worker code
  // rather than serving them publicly (both are verified by SHA-256 against build-manifest.json before deploy,
  // and `_worker.js` is exercised live by `--check-relay`).
  let checked = 0;
  let wasmChecked = 0;
  for (const entry of manifest.files) {
    if (entry.path === "_headers" || entry.path === "_worker.js") continue;
    const urlPath =
      entry.path === "index.html"
        ? "/"
        : entry.path.endsWith("/index.html")
          ? `/${entry.path.slice(0, -"index.html".length)}`
          : `/${entry.path}`;
    const { headers, bytes } = await fetchStrict(`${origin}${urlPath}`);
    const digest = sha256Hex(bytes);
    if (digest !== String(entry.sha256).toLowerCase() || bytes.byteLength !== entry.bytes) {
      throw new Error(`Digest or size mismatch for ${entry.path} (expected ${entry.sha256} / ${entry.bytes} B, got ${digest} / ${bytes.byteLength} B)`);
    }
    if (entry.path === "index.html") {
      const html = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (html.split("\n").some((line) => /<script[^>]*>[^<]/.test(line))) {
        throw new Error("Served index.html contains an inline script");
      }
      if (/(src|href)="https?:\/\//.test(html)) {
        throw new Error("Served index.html references a third-party origin");
      }
      if (!html.includes('integrity="sha384-')) {
        throw new Error("Served index.html is missing SHA-384 subresource integrity attributes");
      }
    }
    if (entry.path.endsWith(".wasm")) {
      const mime = (headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      if (mime !== "application/wasm") {
        throw new Error(`${entry.path} served with Content-Type ${JSON.stringify(mime)}, expected application/wasm`);
      }
      if (entry.path.startsWith("assets/")) {
        const cc = headers.get("cache-control") ?? "";
        if (!cc.includes("immutable")) {
          throw new Error(`${entry.path} served without immutable Cache-Control (${JSON.stringify(cc)})`);
        }
      }
      wasmChecked++;
    }
    checked++;
  }

  if (wasmChecked === 0) {
    throw new Error("build-manifest.json contained no .wasm file");
  }

  console.log(`verified ${origin}: ${checked} files matched SHA-256 (${wasmChecked} wasm), ${REQUIRED_ROOT_HEADERS.length} security headers matched _headers.`);
}

main().catch((error) => {
  console.error(`verify-live failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
