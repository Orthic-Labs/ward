// UI-thread handle on the enrollment worker. The package holds the worker and ends it when a flow is left or the page is
// hidden; the session ends it on a lock. This file names the worker script and the wording.
import { createTrustedWorker, EnrollClient } from "@rightkit/vault-web";
import enrollWorkerUrl from "./worker.ts?worker&url";
import { ENROLL_COPY } from "./messages";

export const enrollClient = new EnrollClient({
  createWorker: () => createTrustedWorker(enrollWorkerUrl, { type: "module", name: "ward-enroll" }),
  copy: ENROLL_COPY,
});
