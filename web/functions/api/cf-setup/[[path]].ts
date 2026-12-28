// Cloudflare Pages Function for https://ward.orthiclabs.com/api/cf-setup/*
// Configuration only: all allowlist, same-origin, bearer-auth, and header-stripping logic
// lives in @rightkit/vault-web (`createCloudflareSetupRelay`).
// Rate limiting is enforced at the Cloudflare edge via the zone `http_ratelimit` rule on `orthiclabs.com`.
import { createCloudflareSetupRelay } from "@rightkit/vault-web";

const handleRelay = createCloudflareSetupRelay({
  routePrefix: "/api/cf-setup",
  workerNamePattern: /^ward-sync(?:-[a-z0-9]{1,24})?$/,
});

export function onRequest(context: { request: Request }): Promise<Response> {
  return handleRelay(context.request);
}
