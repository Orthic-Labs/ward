import { sign_up_pending, sign_up_takes_over } from "rp-wasm";
import { redirectRecord } from "./redirect-record";

// What a reload keeps of sign-up and sign-in: the record the Rust machine asked to be stored, and the sealed record and
// tab key of a redirect to Cloudflare, Google or Apple. All are opaque here.
const CHECKPOINT = "ward-signup";
const signUpTrip = redirectRecord(localStorage, sessionStorage, "ward-signup-redirect", "ward-signup-tab-key");
const recoveryTrip = redirectRecord(localStorage, sessionStorage, "ward-recovery-redirect", "ward-recovery-tab-key");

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
  redirect: signUpTrip.read,
  keepRedirect: signUpTrip.keep,
  forgetRedirect: signUpTrip.forget,
  recoveryRedirect: recoveryTrip.read,
  keepRecoveryRedirect: recoveryTrip.keep,
  forgetRecoveryRedirect: recoveryTrip.forget,
};
