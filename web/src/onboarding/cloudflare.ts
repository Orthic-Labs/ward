// The shape of the Cloudflare setup this app shows. The setup itself (asking Cloudflare for consent, creating the
// database, the bucket and the sync service, and reporting the sign-in address) is @rightkit/vault-web's: this file
// holds no request, no token and no rule. Until that release is adopted, `cloudflareSetup` is undefined and
// CLOUDFLARE_SETUP_WIRED stays false.

export type CloudflareSetupStep = "idle" | "authorizing" | "creating" | "done" | "failed";

export interface CloudflareSetupState {
  step: CloudflareSetupStep;
  busy: boolean;
  /** Our own wording for a failure, or the empty string. */
  error: string;
  /** The sync service's address once it exists, or the empty string. */
  signInAddress: string;
}

export interface CloudflareSetup {
  subscribe(listener: () => void): () => void;
  getState(): CloudflareSetupState;
  /** Sends the person to Cloudflare to approve the access, then creates what the vault needs. */
  connect(): Promise<void>;
  /** The same setup with a token the person made from the pre-filled Cloudflare page. The token is not kept. */
  connectWithToken(token: string): Promise<void>;
  /** The Cloudflare page that opens with exactly the permissions the setup needs already selected. */
  tokenTemplateUrl: string;
}

export const cloudflareSetup: CloudflareSetup | undefined = undefined;
