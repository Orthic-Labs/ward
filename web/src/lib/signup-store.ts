import { sign_up_pending, sign_up_takes_over } from "rp-wasm";

// What a reload keeps of sign-up and sign-in: the record the Rust machine asked to be stored, and the sealed record and
// tab key of a redirect to Cloudflare, Google or Apple. All are opaque here.
const CHECKPOINT = "ward-signup";
const SEALED = "ward-signup-redirect";
const TAB_KEY = "ward-signup-tab-key";
const RECOVERY_SEALED = "ward-recovery-redirect";
const RECOVERY_TAB_KEY = "ward-recovery-tab-key";
const PROVIDER_SEALED = "ward-provider-redirect";
const PROVIDER_TAB_KEY = "ward-provider-tab-key";

export const signUpStore = {
  checkpoint: (): string | undefined => localStorage.getItem(CHECKPOINT) ?? undefined,
  /** A sign-up was started and its last screen has not been left. The rule is the core's. */
  pending: (): boolean => sign_up_pending(localStorage.getItem(CHECKPOINT) ?? undefined),
  /** Whether sign-up takes the screen from a browser that holds a vault. The rule is the core's. */
  takesOver: (returning: boolean, unlocked: boolean): boolean =>
    sign_up_takes_over(localStorage.getItem(CHECKPOINT) ?? undefined, returning, window.location.search, unlocked),
  keepCheckpoint(value: string | null): void {
    if (value === null) localStorage.removeItem(CHECKPOINT);
    else localStorage.setItem(CHECKPOINT, value);
  },
  redirect(): { tabKey: string; sealed: string } | undefined {
    const tabKey = sessionStorage.getItem(TAB_KEY);
    const sealed = localStorage.getItem(SEALED);
    return sealed === null ? undefined : { tabKey: tabKey ?? "", sealed };
  },
  keepRedirect(tabKey: string, sealed: string): void {
    this.forgetProviderRedirect();
    sessionStorage.setItem(TAB_KEY, tabKey);
    localStorage.setItem(SEALED, sealed);
  },
  forgetRedirect(): void {
    sessionStorage.removeItem(TAB_KEY);
    localStorage.removeItem(SEALED);
  },
  recoveryRedirect(): { tabKey: string; sealed: string } | undefined {
    const tabKey = sessionStorage.getItem(RECOVERY_TAB_KEY);
    const sealed = localStorage.getItem(RECOVERY_SEALED);
    return sealed === null ? undefined : { tabKey: tabKey ?? "", sealed };
  },
  keepRecoveryRedirect(tabKey: string, sealed: string): void {
    this.forgetProviderRedirect();
    sessionStorage.setItem(RECOVERY_TAB_KEY, tabKey);
    localStorage.setItem(RECOVERY_SEALED, sealed);
  },
  forgetRecoveryRedirect(): void {
    sessionStorage.removeItem(RECOVERY_TAB_KEY);
    localStorage.removeItem(RECOVERY_SEALED);
  },
  /** The kept record of a trip to Google or Apple, once the address bar holds what they sent back. */
  providerReturn(): { callback: string; tabKey: string; sealed: string } | undefined {
    const sealed = localStorage.getItem(PROVIDER_SEALED);
    if (sealed === null || (window.location.hash === "" && window.location.search === "")) return undefined;
    return { callback: window.location.href, tabKey: sessionStorage.getItem(PROVIDER_TAB_KEY) ?? "", sealed };
  },
  keepProviderRedirect(tabKey: string, sealed: string): void {
    this.forgetRecoveryRedirect();
    sessionStorage.setItem(PROVIDER_TAB_KEY, tabKey);
    localStorage.setItem(PROVIDER_SEALED, sealed);
  },
  forgetProviderRedirect(): void {
    sessionStorage.removeItem(PROVIDER_TAB_KEY);
    localStorage.removeItem(PROVIDER_SEALED);
  },
};
      if ((parsed.provider === "google" || parsed.provider === "apple") && typeof parsed.state === "string" && typeof parsed.nonce === "string") {
        return { provider: parsed.provider, state: parsed.state, nonce: parsed.nonce };
      }
    } catch {
      // malformed pending record is ignored
    }
    return undefined;
  },
  keepOAuthPending(provider: "google" | "apple", state: string, nonce: string): void {
    sessionStorage.setItem(OAUTH_PENDING, JSON.stringify({ provider, state, nonce }));
  },
  forgetOAuthPending(): void {
    sessionStorage.removeItem(OAUTH_PENDING);
  },
};
