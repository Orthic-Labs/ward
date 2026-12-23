// Single IPC seam to the Tauri shell. There is no browser stand-in: UI behaviour is verified
// against the real app (rightkit-qa native scenarios), never against an in-page mock.
import { createInvoke } from "@rightkit/tauri";

export const invoke = createInvoke({
  unavailable: (command) => `"${command}" needs the Tauri shell; install a development build with \`right-release dev\``,
});
