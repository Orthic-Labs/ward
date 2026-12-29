// Same-origin BroadcastChannel bridge between the unlocked vault page (`/`) and the isolated
// `/setup/` OAuth popup window.
//
// Security boundaries:
// - `/` never loads or connects to `https://dash.cloudflare.com` (strict vault CSP preserved).
// - `/setup/` popup holds the short-lived OAuth token, performs D1/R2/Worker setup, and revokes
//   the OAuth token at `https://dash.cloudflare.com/oauth2/revoke` before closing.
// - Only public claim data (`ownerRootSignKey` + signed `entryJson`) and bare `https://*.workers.dev`
//   origins cross the channel; no passwords, Secret Keys, vault keys, or OAuth tokens ever cross.

import type { PreparedOwnerClaim } from "./setup-flow-logic";

const CHANNEL_PREFIX = "ward-cf-oauth-";
const POPUP_NONCE_KEY = "ward.cf.popup.nonce.v1";

export type PopupToOpenerMessage =
  | { readonly type: "request-claim"; readonly id: string }
  | { readonly type: "pin-origin"; readonly id: string; readonly origin: string }
  | { readonly type: "verify-ownership"; readonly id: string; readonly origin: string }
  | { readonly type: "done"; readonly signInAddress: string }
  | { readonly type: "error"; readonly message: string }
  | { readonly type: "cancelled" };

export type OpenerToPopupMessage =
  | { readonly type: "claim-result"; readonly id: string; readonly ok: true; readonly claim: PreparedOwnerClaim }
  | { readonly type: "claim-result"; readonly id: string; readonly ok: false; readonly error: string }
  | { readonly type: "pin-result"; readonly id: string; readonly ok: boolean; readonly error?: string }
  | { readonly type: "ownership-result"; readonly id: string; readonly ok: true; readonly verified: boolean }
  | { readonly type: "ownership-result"; readonly id: string; readonly ok: false; readonly error: string };

export interface OAuthPopupHandlers {
  readonly prepareOwnerClaim: () => Promise<PreparedOwnerClaim>;
  readonly pinOrigin: (origin: string) => Promise<void>;
  readonly verifyOwnership: (origin: string) => Promise<boolean>;
  readonly onDone: (signInAddress: string) => void;
  readonly onError: (message: string) => void;
  readonly onCancelled: () => void;
}

export interface ChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
}

function randomNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Reads and stores the popup nonce from `?popup=<nonce>` when `/setup/` opens in popup mode. */
export function capturePopupNonce(
  href: string = window.location.href,
  storage: Storage | null = typeof sessionStorage !== "undefined" ? sessionStorage : null,
): string | null {
  try {
    const parsed = new URL(href);
    const param = parsed.searchParams.get("popup");
    if (param && /^[0-9a-f]{32}$/.test(param)) {
      storage?.setItem(POPUP_NONCE_KEY, param);
      return param;
    }
  } catch {
    // Ignore malformed URL.
  }
  const saved = storage?.getItem(POPUP_NONCE_KEY) ?? null;
  return saved && /^[0-9a-f]{32}$/.test(saved) ? saved : null;
}

export function clearPopupNonce(
  storage: Storage | null = typeof sessionStorage !== "undefined" ? sessionStorage : null,
): void {
  try {
    storage?.removeItem(POPUP_NONCE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

/**
 * Starts the `/setup/?popup=<nonce>` OAuth popup from `/`, keeping the unlocked vault tab alive.
 * Returns a cleanup handle, or `null` when the browser blocks popups.
 */
export function openCloudflareOAuthPopup(
  handlers: OAuthPopupHandlers,
  options?: {
    readonly openWindow?: (url: string, name: string, features: string) => Window | null;
    readonly createChannel?: (name: string) => ChannelLike;
  },
): { readonly cancel: () => void } | null {
  const nonce = randomNonce();
  const makeChannel = options?.createChannel ?? ((name: string) => new BroadcastChannel(name));
  const openWin = options?.openWindow ?? ((u, n, f) => window.open(u, n, f));

  const channel = makeChannel(`${CHANNEL_PREFIX}${nonce}`);
  let settled = false;
  let closePoll: ReturnType<typeof setInterval> | undefined;

  const cleanup = () => {
    if (closePoll !== undefined) {
      clearInterval(closePoll);
      closePoll = undefined;
    }
    try {
      channel.close();
    } catch {
      // Ignore close errors.
    }
  };

  channel.onmessage = (event: MessageEvent<unknown>) => {
    const msg = event.data as PopupToOpenerMessage | null;
    if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;

    if (msg.type === "request-claim") {
      void handlers
        .prepareOwnerClaim()
        .then(
          (claim) => channel.postMessage({ type: "claim-result", id: msg.id, ok: true, claim } satisfies OpenerToPopupMessage),
          (err) =>
            channel.postMessage({
              type: "claim-result",
              id: msg.id,
              ok: false,
              error: err instanceof Error ? err.message : "Could not prepare vault claim.",
            } satisfies OpenerToPopupMessage),
        );
      return;
    }

    if (msg.type === "pin-origin") {
      void handlers
        .pinOrigin(msg.origin)
        .then(
          () => channel.postMessage({ type: "pin-result", id: msg.id, ok: true } satisfies OpenerToPopupMessage),
          (err) =>
            channel.postMessage({
              type: "pin-result",
              id: msg.id,
              ok: false,
              error: err instanceof Error ? err.message : "Could not save sync address.",
            } satisfies OpenerToPopupMessage),
        );
      return;
    }

    if (msg.type === "verify-ownership") {
      void handlers
        .verifyOwnership(msg.origin)
        .then(
          (verified) =>
            channel.postMessage({ type: "ownership-result", id: msg.id, ok: true, verified } satisfies OpenerToPopupMessage),
          (err) =>
            channel.postMessage({
              type: "ownership-result",
              id: msg.id,
              ok: false,
              error: err instanceof Error ? err.message : "Could not verify vault ownership.",
            } satisfies OpenerToPopupMessage),
        );
      return;
    }

    if (msg.type === "done") {
      if (settled) return;
      settled = true;
      cleanup();
      handlers.onDone(msg.signInAddress);
      return;
    }

    if (msg.type === "error") {
      if (settled) return;
      settled = true;
      cleanup();
      handlers.onError(msg.message);
      return;
    }

    if (msg.type === "cancelled") {
      if (settled) return;
      settled = true;
      cleanup();
      handlers.onCancelled();
    }
  };

  const popup = openWin(`/setup/?popup=${encodeURIComponent(nonce)}`, "ward-cf-oauth", "popup,width=560,height=720");
  if (!popup) {
    cleanup();
    return null;
  }

  // Detect if the user manually closes the popup window before finishing.
  closePoll = setInterval(() => {
    try {
      if (popup.closed && !settled) {
        settled = true;
        cleanup();
        handlers.onCancelled();
      }
    } catch {
      // Cross-origin frame access error while on dash.cloudflare.com is ignored; window.closed is readable.
    }
  }, 600);

  return {
    cancel() {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        popup.close();
      } catch {
        // Ignore cross-origin close errors.
      }
    },
  };
}

/** Popup-side RPC client talking back to the unlocked `/` tab over the nonce-scoped BroadcastChannel. */
export function createPopupBridgeClient(
  nonce: string,
  createChannel: (name: string) => ChannelLike = (name) => new BroadcastChannel(name),
) {
  const channel = createChannel(`${CHANNEL_PREFIX}${nonce}`);
  const pending = new Map<string, { resolve: (msg: OpenerToPopupMessage) => void; reject: (err: Error) => void }>();

  channel.onmessage = (event: MessageEvent<unknown>) => {
    const msg = event.data as OpenerToPopupMessage | null;
    if (!msg || typeof msg !== "object" || typeof msg.id !== "string") return;
    const waiter = pending.get(msg.id);
    if (!waiter) return;
    pending.delete(msg.id);
    waiter.resolve(msg);
  };

  function rpc(msg: PopupToOpenerMessage & { readonly id: string }, timeoutMs = 15_000): Promise<OpenerToPopupMessage> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(msg.id);
        reject(new Error("The main Ward tab did not respond. Close this window and try again."));
      }, timeoutMs);
      pending.set(msg.id, {
        resolve: (reply) => {
          clearTimeout(timer);
          resolve(reply);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      channel.postMessage(msg);
    });
  }

  return {
    async requestOwnerClaim(): Promise<PreparedOwnerClaim> {
      const reply = await rpc({ type: "request-claim", id: randomNonce() });
      if (reply.type === "claim-result" && reply.ok) return reply.claim;
      throw new Error(reply.type === "claim-result" ? reply.error : "Unexpected claim response.");
    },
    async pinOrigin(origin: string): Promise<void> {
      const reply = await rpc({ type: "pin-origin", id: randomNonce(), origin });
      if (reply.type === "pin-result" && reply.ok) return;
      throw new Error(reply.type === "pin-result" && reply.error ? reply.error : "Could not save sync address.");
    },
    async verifyOwnership(origin: string): Promise<boolean> {
      const reply = await rpc({ type: "verify-ownership", id: randomNonce(), origin });
      if (reply.type === "ownership-result" && reply.ok) return reply.verified;
      throw new Error(reply.type === "ownership-result" ? reply.error : "Could not verify ownership.");
    },
    sendDone(signInAddress: string): void {
      channel.postMessage({ type: "done", signInAddress } satisfies PopupToOpenerMessage);
    },
    sendError(message: string): void {
      channel.postMessage({ type: "error", message } satisfies PopupToOpenerMessage);
    },
    sendCancelled(): void {
      channel.postMessage({ type: "cancelled" } satisfies PopupToOpenerMessage);
    },
    close(): void {
      try {
        channel.close();
      } catch {
        // Ignore close errors.
      }
    },
  };
}
