// Cloudflare Pages Function for https://ward.orthiclabs.com/api/cf-setup/*
// Configuration only: all allowlist, same-origin, bearer-auth, header-stripping, and rate-limit logic
// lives in @rightkit/vault-web (`createCloudflareSetupRelay`).
import { createCloudflareSetupRelay } from "@rightkit/vault-web";

const handleRelay = createCloudflareSetupRelay({
  routePrefix: "/api/cf-setup",
  workerNamePattern: /^ward-sync(?:-[a-z0-9]{1,24})?$/,
  rateLimit: {
    maxRequests: 40,
    windowMs: 60_000,
    maxBuckets: 4096,
  },
});

export function onRequest(context: { request: Request }): Promise<Response> {
  return handleRelay(context.request);
}
