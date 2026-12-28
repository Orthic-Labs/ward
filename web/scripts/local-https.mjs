#!/usr/bin/env node
// Local HTTPS development front for Ward web vault:
//   1. Serves `web/dist/` on `https://vault.ward.localhost:<VAULT_PORT>` (default 8443) with every header rule from
//      `web/dist/_headers` applied verbatim and `.wasm` served as `application/wasm`.
//   2. Terminates TLS on `https://api.ward.localhost:<API_PORT>` (default 8444) and proxies to the local
//      Rust `rightkit-vault-sync-server` selfhost binary (`http://127.0.0.1:8787` by default).
//
// Browser-facing origins must be `.localhost` HTTPS hostnames (never `http://` or `127.0.0.1`) so `VITE_SYNC_ORIGIN`
// build-time CSP, Trusted Types, Safari workers, and WebAuthn RP IDs match production.
import { createServer as createHttpsServer } from "node:https";
import { request as httpRequest } from "node:http";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) throw new Error(`Unexpected argument: ${arg}`);
    const key = arg.slice(2);
    const val = argv[i + 1];
    if (val === undefined || val.startsWith("--")) throw new Error(`Missing value for --${key}`);
    out[key] = val;
    i++;
  }
  return out;
}

const CLI = parseCliArgs(process.argv.slice(2));
const WEB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST_DIR = path.resolve(CLI["dist"] ?? path.join(WEB_DIR, "dist"));
const TLS_DIR = path.resolve(CLI["tls-dir"] ?? path.join(WEB_DIR, ".cache", "local-tls"));
const CERT_PATH = path.resolve(CLI["cert"] ?? path.join(TLS_DIR, "ward.localhost.pem"));
const KEY_PATH = path.resolve(CLI["key"] ?? path.join(TLS_DIR, "ward.localhost-key.pem"));

const VAULT_HOST = CLI["vault-host"] ?? "vault.ward.localhost";
const API_HOST = CLI["api-host"] ?? "api.ward.localhost";
const VAULT_PORT = Number(CLI["vault-port"] ?? "8443");
const API_PORT = Number(CLI["api-port"] ?? "8444");
const SELFHOST_UPSTREAM = CLI["upstream"] ?? "http://127.0.0.1:8787";

const MIME_TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".wasm", "application/wasm"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".ico", "image/x-icon"],
  [".txt", "text/plain; charset=utf-8"],
]);

function assertLocalhostName(host, label) {
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.localhost$/i.test(host)) {
    throw new Error(`${label} must be a .localhost hostname (got ${JSON.stringify(host)}); never use 127.0.0.1 or plain http://.`);
  }
}

function assertPort(port, label) {
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${label} must be a valid TCP port (1..65535).`);
  }
}

/** Parse Cloudflare-style `_headers` file into ordered `{ prefix, headers }` rules. */
function parseHeadersFile(text) {
  const rules = [];
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      current = { pattern: line.trim(), headers: [] };
      rules.push(current);
      continue;
    }
    if (!current) throw new Error(`_headers line without path rule: ${line}`);
    const sep = line.indexOf(":");
    if (sep <= 0) throw new Error(`malformed _headers line: ${line}`);
    current.headers.push([line.slice(0, sep).trim(), line.slice(sep + 1).trim()]);
  }
  return rules;
}

function matchesPattern(pattern, pathname) {
  if (pattern === "/*") return true;
  if (pattern.endsWith("/*")) return pathname.startsWith(pattern.slice(0, -1));
  return pathname === pattern;
}

function headersForPath(rules, pathname) {
  const out = new Map();
  for (const rule of rules) {
    if (!matchesPattern(rule.pattern, pathname)) continue;
    for (const [name, value] of rule.headers) out.set(name, value);
  }
  return out;
}

function resolveStaticFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  const rel = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  if (rel === "" || rel.startsWith("_headers")) return null;
  const full = path.resolve(DIST_DIR, rel);
  if (!full.startsWith(`${DIST_DIR}${path.sep}`)) return null;
  if (!existsSync(full)) return null;
  const stat = lstatSync(full);
  if (!stat.isFile() || stat.isSymbolicLink()) return null;
  return full;
}

function main() {
  assertLocalhostName(VAULT_HOST, "WARD_VAULT_HOST");
  assertLocalhostName(API_HOST, "WARD_API_HOST");
  assertPort(VAULT_PORT, "WARD_VAULT_PORT");
  assertPort(API_PORT, "WARD_API_PORT");
  if (VAULT_PORT === API_PORT) throw new Error("WARD_VAULT_PORT and WARD_API_PORT must differ.");

  const upstream = new URL(SELFHOST_UPSTREAM);
  if (upstream.protocol !== "http:" || (upstream.hostname !== "127.0.0.1" && upstream.hostname !== "localhost" && upstream.hostname !== "::1")) {
    throw new Error(`WARD_SELFHOST_UPSTREAM must point to local loopback HTTP (got ${SELFHOST_UPSTREAM}).`);
  }
  if (!existsSync(CERT_PATH) || !existsSync(KEY_PATH)) {
    throw new Error(
      `Missing local TLS certificate/key at ${CERT_PATH} and ${KEY_PATH}.\n` +
      `Generate them with mkcert:\n` +
      `  mkdir -p ${TLS_DIR}\n` +
      `  mkcert -cert-file ${CERT_PATH} -key-file ${KEY_PATH} ${VAULT_HOST} ${API_HOST}`,
    );
  }
  const headersPath = path.join(DIST_DIR, "_headers");
  if (!existsSync(path.join(DIST_DIR, "index.html")) || !existsSync(headersPath)) {
    throw new Error(`Built web vault missing at ${DIST_DIR}. Build it first with VITE_SYNC_ORIGIN=https://${API_HOST}:${API_PORT} pnpm run build:release.`);
  }

  const tls = { cert: readFileSync(CERT_PATH), key: readFileSync(KEY_PATH) };
  const rules = parseHeadersFile(readFileSync(headersPath, "utf8"));

  const vaultServer = createHttpsServer(tls, (req, res) => {
    const method = req.method ?? "GET";
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed\n");
      return;
    }
    const url = new URL(req.url ?? "/", `https://${VAULT_HOST}:${VAULT_PORT}`);
    const file = resolveStaticFile(url.pathname);
    const applied = headersForPath(rules, url.pathname);
    if (!file) {
      for (const [name, value] of applied) res.setHeader(name, value);
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found\n");
      return;
    }
    const body = readFileSync(file);
    const ext = path.extname(file).toLowerCase();
    for (const [name, value] of applied) res.setHeader(name, value);
    res.setHeader("Content-Type", MIME_TYPES.get(ext) ?? "application/octet-stream");
    res.setHeader("Content-Length", String(body.byteLength));
    res.writeHead(200);
    res.end(method === "HEAD" ? undefined : body);
  });

  const apiServer = createHttpsServer(tls, (req, res) => {
    const proxyHeaders = { ...req.headers };
    delete proxyHeaders.host;
    const proxy = httpRequest(
      {
        hostname: upstream.hostname,
        port: upstream.port || 80,
        path: req.url ?? "/",
        method: req.method ?? "GET",
        headers: proxyHeaders,
      },
      (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
        upstreamRes.pipe(res);
      },
    );
    proxy.on("error", () => {
      if (!res.headersSent) res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: { code: "upstream_unavailable", message: "selfhost sync server is not reachable" } }));
    });
    req.pipe(proxy);
  });

  vaultServer.listen(VAULT_PORT, "127.0.0.1", () => {
    console.log(`Ward web vault (HTTPS): https://${VAULT_HOST}:${VAULT_PORT}  (serving ${DIST_DIR} with _headers)`);
  });
  apiServer.listen(API_PORT, "127.0.0.1", () => {
    console.log(`Ward sync proxy (HTTPS): https://${API_HOST}:${API_PORT} -> ${SELFHOST_UPSTREAM}`);
  });

  const shutdown = () => {
    vaultServer.close();
    apiServer.close();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
