// Native concealed clipboard (RP-C87) with verified timed auto-clear. The rule lives in @rightkit/vault-ui; this module
// only binds it to the shell's commands. Inside Tauri the shell's `clipboard_copy_secret` marks the copy concealed and
// `clipboard_clear_secret` clears it only while it still holds that copy, so raw clipboard reads never reach the webview.
// Outside Tauri (browser dev) the page clipboard is used with the verified-clear digest.
import { invoke } from "@tauri-apps/api/core";
import { createSecretClipboard, type ClearOutcome, type ConcealedClipboard } from "@rightkit/vault-ui";

export type { ClearOutcome };

const inTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const concealed: ConcealedClipboard = {
  copy: async (value) => {
    await invoke<boolean>("clipboard_copy_secret", { value });
  },
  clear: () => invoke<boolean>("clipboard_clear_secret"),
};

const clipboard = createSecretClipboard({
  text: { writeText: (t) => navigator.clipboard.writeText(t), readText: () => navigator.clipboard.readText() },
  ...(inTauri() ? { concealed } : {}),
});

/** Copy something that is not secret (a user name, a site). No clear is scheduled. */
export const copyText = clipboard.copyText;
/** Copy a secret and schedule the verified clear. Inside the app only the native concealed clipboard is used. */
export const copySecret = clipboard.copySecret;
/** Clear the clipboard if, and only if, it still holds the last secret copied. Runs on the timer and on lock. */
export const clearIfOurs = clipboard.clearIfOurs;
