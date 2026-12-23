// UI-thread handle on the enrollment worker. The package holds the worker and ends it when a flow is left or the page is
// hidden; the session ends it on a lock. This file names the worker script and the wording.
import { EnrollClient } from "@rightkit/vault-web";
import { ENROLL_COPY } from "./messages";

export const enrollClient = new EnrollClient({
  createWorker: () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "rightpass-enroll" }),
  copy: ENROLL_COPY,
});
