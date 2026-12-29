// What a reload keeps of sign-up: the record the Rust machine asked to be stored, and the sealed record and tab key of a
// Cloudflare redirect. All three are opaque here.
const CHECKPOINT = "ward-signup";
const SEALED = "ward-signup-redirect";
const TAB_KEY = "ward-signup-tab-key";

export const signUpStore = {
  checkpoint: (): string | undefined => localStorage.getItem(CHECKPOINT) ?? undefined,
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
};
