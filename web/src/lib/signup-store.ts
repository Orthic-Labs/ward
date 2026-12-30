import { sign_up_pending, sign_up_takes_over } from "rp-wasm";

// What a reload keeps of sign-up and sign-in: the record the Rust machine asked to be stored, and the sealed record and
// tab key of a redirect to Cloudflare, Google or Apple. All are opaque here.
const CHECKPOINT = "ward-signup";
const SEALED = "ward-signup-redirect";
const TAB_KEY = "ward-signup-tab-key";
const RECOVERY_SEALED = "ward-recovery-redirect";
const RECOVERY_TAB_KEY = "ward-recovery-tab-key";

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
    sessionStorage.setItem(RECOVERY_TAB_KEY, tabKey);
    localStorage.setItem(RECOVERY_SEALED, sealed);
  },
  forgetRecoveryRedirect(): void {
    sessionStorage.removeItem(RECOVERY_TAB_KEY);
    localStorage.removeItem(RECOVERY_SEALED);
  },
};
