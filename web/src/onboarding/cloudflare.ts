// Ward's Cloudflare setup configuration over @rightkit/vault-web (`createCloudflareSetup`).
// All PKCE OAuth, token verification, SHA-256 bundle verification, D1/R2/Worker provisioning,
// health checks, and one-time owner claim logic lives in RightKit; this file supplies only Ward's
// resource names, origins, and environment configuration.

import {
  CLOUDFLARE_SETUP_SCOPES,
  createCloudflareSetup,
  type CloudflareAccountChoice,
  type CloudflareOwnerClaimInput,
  type CloudflareSetup,
  type CloudflareSetupState,
  type CloudflareSetupStep,
  type CloudflareWorkerBundle,
} from "@rightkit/vault-web";

export type {
  CloudflareAccountChoice,
  CloudflareOwnerClaimInput,
  CloudflareSetup,
  CloudflareSetupState,
  CloudflareSetupStep,
};

import { EXPECTED_SYNC_WORKER_HASHES } from "virtual:sync-worker-hashes";

const WEB_ORIGIN = "https://ward.orthiclabs.com";
// Public PKCE OAuth client ID for Ward (private until explicitly promoted to public).
const DEFAULT_WARD_OAUTH_CLIENT_ID = "3263a35d60a3f79480a79b8ad79e90bf";
const OAUTH_CLIENT_ID = (import.meta.env["VITE_CF_OAUTH_CLIENT_ID"] as string | undefined) || DEFAULT_WARD_OAUTH_CLIENT_ID;
const ACTIVE_WEB_ORIGIN = typeof window !== "undefined" ? window.location.origin : WEB_ORIGIN;

function requireExpectedWorkerHashes(): Readonly<Record<string, string>> {
  if (!EXPECTED_SYNC_WORKER_HASHES || Object.keys(EXPECTED_SYNC_WORKER_HASHES).length === 0) {
    throw new Error("Sync service bundle integrity hashes are missing from this build.");
  }
  return EXPECTED_SYNC_WORKER_HASHES;
}

async function loadWardSyncWorkerBundle(): Promise<CloudflareWorkerBundle> {
  // Fail closed if page-baked hashes are absent before fetching or uploading anything.
  requireExpectedWorkerHashes();
  // Fetch the same-origin packaged Rust sync Worker manifest and parts; RightKit verifies each part's SHA-256
  // digest against the hashes baked into the SRI-protected page before uploading anything to Cloudflare.
  const res = await fetch("/sync-worker/bundle.json", { cache: "no-store", redirect: "error" });
  if (!res.ok) {
    throw new Error("Sync service bundle is not included in this build yet.");
  }
  const manifest = (await res.json()) as {
    mainModule: string;
    compatibilityDate: string;
    parts: ReadonlyArray<{ name: string; contentType: string; path: string; sha256: string }>;
  };
  const parts = await Promise.all(
    manifest.parts.map(async (part) => {
      const partRes = await fetch(part.path, { cache: "no-store", redirect: "error" });
      if (!partRes.ok) throw new Error(`Missing sync worker asset ${part.name}`);
      return {
        name: part.name,
        contentType: part.contentType,
        content: new Uint8Array(await partRes.arrayBuffer()),
        sha256: part.sha256,
      };
    }),
  );
  return {
    mainModule: manifest.mainModule,
    compatibilityDate: manifest.compatibilityDate,
    parts,
  };
}

let originPinHandler: ((signInAddress: string) => Promise<void>) | null = null;
let ownershipVerifier: ((signInAddress: string) => Promise<boolean>) | null = null;

/** Registers the vault-worker handler that pins the claimed `syncOrigin` in IndexedDB. */
export function registerOriginPinHandler(handler: (signInAddress: string) => Promise<void>): void {
  originPinHandler = handler;
}

/** Registers the vault-worker handler that proves device ownership via `/v2/device/challenge` + `/v2/device/session`. */
export function registerOwnershipVerifier(verifier: (signInAddress: string) => Promise<boolean>): void {
  ownershipVerifier = verifier;
}

export const cloudflareSetup: CloudflareSetup = createCloudflareSetup({
  relayBasePath: "/api/cf-setup",
  oauthClientId: OAUTH_CLIENT_ID,
  // OAuth returns strictly to `/setup`, the only route whose CSP allows `https://dash.cloudflare.com`.
  redirectUri: `${ACTIVE_WEB_ORIGIN}/setup`,
  scopes: CLOUDFLARE_SETUP_SCOPES,
  appId: "ward",
  webOrigin: ACTIVE_WEB_ORIGIN,
  workerName: "ward-sync",
  databaseName: "ward-sync-db",
  bucketName: "ward-sync-blobs",
  loadWorkerBundle: loadWardSyncWorkerBundle,
  // Fail closed: require page-baked SHA-256 hashes (empty sentinel triggers verifyWorkerBundleHashes refusal if missing).
  expectedPartHashes: EXPECTED_SYNC_WORKER_HASHES ?? Object.freeze({}),
  verifyDeviceOwnership: async (signInAddress) => {
    if (!ownershipVerifier) {
      throw new Error("Device ownership verifier is not registered.");
    }
    return ownershipVerifier(signInAddress);
  },
  onClaimed: async (signInAddress) => {
    if (!originPinHandler) {
      throw new Error("Origin pin handler is not registered.");
    }
    await originPinHandler(signInAddress);
  },
  tokenTemplateName: "Ward Sync Setup",
});
