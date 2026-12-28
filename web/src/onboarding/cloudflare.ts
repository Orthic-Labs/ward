// Ward's Cloudflare setup configuration over @rightkit/vault-web (`createCloudflareSetup`).
// All PKCE OAuth, token verification, D1/R2/Worker provisioning, and relay logic lives in RightKit;
// this file supplies only Ward's resource names, origins, and environment configuration.

import {
  CLOUDFLARE_SETUP_SCOPES,
  createCloudflareSetup,
  type CloudflareAccountChoice,
  type CloudflareClaimContext,
  type CloudflareD1Migration,
  type CloudflareSetup,
  type CloudflareSetupState,
  type CloudflareSetupStep,
  type CloudflareWorkerBundle,
} from "@rightkit/vault-web";

export type { CloudflareAccountChoice, CloudflareClaimContext, CloudflareSetup, CloudflareSetupState, CloudflareSetupStep };

const WEB_ORIGIN = "https://ward.orthiclabs.com";
const OAUTH_CLIENT_ID = (import.meta.env["VITE_CF_OAUTH_CLIENT_ID"] as string | undefined) ?? "";

async function loadWardSyncWorkerBundle(): Promise<CloudflareWorkerBundle> {
  // Fetch the same-origin packaged Rust sync Worker manifest and its canonical SQL migrations.
  const res = await fetch("/sync-worker/bundle.json", { cache: "no-store" });
  if (!res.ok) {
    throw new Error("Sync service bundle is not included in this preview build yet.");
  }
  const manifest = (await res.json()) as {
    mainModule: string;
    compatibilityDate: string;
    parts: ReadonlyArray<{ name: string; contentType: string; path: string }>;
    migrations: ReadonlyArray<{ id: string; path: string }>;
  };
  const parts = await Promise.all(
    manifest.parts.map(async (part) => {
      const partRes = await fetch(part.path, { cache: "no-store" });
      if (!partRes.ok) throw new Error(`Missing sync worker asset ${part.name}`);
      return {
        name: part.name,
        contentType: part.contentType,
        content: new Uint8Array(await partRes.arrayBuffer()),
      };
    }),
  );
  const migrations: CloudflareD1Migration[] = await Promise.all(
    (manifest.migrations ?? []).map(async (mig) => {
      const migRes = await fetch(mig.path, { cache: "no-store" });
      if (!migRes.ok) throw new Error(`Missing database migration ${mig.id}`);
      return { id: mig.id, sql: await migRes.text() };
    }),
  );
  return {
    mainModule: manifest.mainModule,
    compatibilityDate: manifest.compatibilityDate,
    parts,
    migrations,
  };
}

let claimHandler: ((context: CloudflareClaimContext) => Promise<void>) | null = null;

/** Registers the vault-worker owner claim handler once runtime sync origin wiring (section 4.2) is connected. */
export function registerOwnerClaimHandler(handler: (context: CloudflareClaimContext) => Promise<void>): void {
  claimHandler = handler;
}

export const cloudflareSetup: CloudflareSetup = createCloudflareSetup({
  relayBasePath: "/api/cf-setup",
  oauthClientId: OAUTH_CLIENT_ID,
  redirectUri: typeof window !== "undefined" ? `${window.location.origin}/` : `${WEB_ORIGIN}/`,
  scopes: CLOUDFLARE_SETUP_SCOPES,
  appId: "ward",
  webOrigin: WEB_ORIGIN,
  workerName: "ward-sync",
  databaseName: "ward-sync-db",
  bucketName: "ward-sync-blobs",
  loadWorkerBundle: loadWardSyncWorkerBundle,
  onClaimReady: async (context) => {
    if (!claimHandler) {
      throw new Error("Owner claim handler is not wired in this build yet.");
    }
    await claimHandler(context);
  },
  tokenTemplateName: "Ward Sync Setup",
});
