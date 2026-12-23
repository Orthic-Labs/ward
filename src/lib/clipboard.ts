// The app's one secret clipboard (RP-C87) with verified timed auto-clear. The rule lives in @rightkit/vault-ui and the
// native concealed adapter in @rightkit/tauri-shell: inside Tauri the copy is marked concealed, outside (browser dev) the
// page clipboard is used with the verified-clear digest.
import { tauriConcealedClipboard } from "@rightkit/tauri-shell";
import { createSecretClipboard, type ClearOutcome } from "@rightkit/vault-ui";

export type { ClearOutcome };

export const clipboard = createSecretClipboard({ concealed: tauriConcealedClipboard() });

/** Copy something that is not secret (a user name, a site). No clear is scheduled. */
export const copyText = clipboard.copyText;
/** Copy a secret and schedule the verified clear. Inside the app only the native concealed clipboard is used. */
export const copySecret = clipboard.copySecret;
