// UI-thread handle on the enrollment worker. The package holds the worker and the table of waiting calls; this file names
// the worker script and the wording. The worker is started on first use and terminated by `stop()`, which the UI calls when a
// flow ends, when the page is hidden and on any lock, so no pairing or recovery session outlives the screen that owns it.
import { EnrollClient } from "@rightkit/vault-web";
import { ENROLL_COPY } from "./messages";

export const enrollClient = new EnrollClient({
  createWorker: () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "rightpass-enroll" }),
  copy: ENROLL_COPY,
});

// A hidden or unloaded page ends every pairing, recovery and passkey session. They are short and restartable.
if (typeof window !== "undefined") window.addEventListener("pagehide", () => enrollClient.stop());
