// The web page's clipboard, bound to the shared rule in @rightkit/vault-ui: a copy of a secret is cleared after the delay
// only while the clipboard still holds it, and only a keyed digest of the value is kept for the wait.
import { createSecretClipboard } from "@rightkit/vault-ui";

const clipboard = createSecretClipboard({
  text: { writeText: (t) => navigator.clipboard.writeText(t), readText: () => navigator.clipboard.readText() },
});

export const copyText = clipboard.copyText;
export const copySecret = clipboard.copySecret;
export const clearIfOurs = clipboard.clearIfOurs;
