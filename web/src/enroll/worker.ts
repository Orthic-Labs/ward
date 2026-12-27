// The enrollment worker's entry for the web vault (W3-07). The package does the pairing, recovery, roster and passkey work.
// This file names what is this app's: the wasm module it loads, the database that keeps the device records, the sync
// origin from the build, the passkey's names and the wording from ./messages. Keys stay in wasm memory.
import { bindEnrollWasm, normalizeSyncOrigin, openIndexedDb, startEnrollWorker, type EnrollWasmBindings, type EnrollWorkerScope } from "@rightkit/vault-web";
import init, * as rp from "rp-wasm";
import { ENROLL_COPY } from "./messages";
import { DB_BLOCKED_MESSAGE, DB_NAME, ENROLL_DB_NAME } from "../lib/product";

const storage = indexedDB;

startEnrollWorker({
  scope: self as unknown as EnrollWorkerScope,
  // The generated module's surface, after its `init()`. The package checks its ABI before the first call.
  wasm: bindEnrollWasm(async () => {
    await init();
    return rp as unknown as EnrollWasmBindings;
  }),
  openVaultBackend: () => openIndexedDb(storage, { name: DB_NAME, blocked: DB_BLOCKED_MESSAGE }),
  enrollDatabase: { factory: storage, name: ENROLL_DB_NAME },
  syncOrigin: normalizeSyncOrigin(import.meta.env["VITE_SYNC_ORIGIN"] as string | undefined),
  passkey: { rpName: "Ward", userLabel: "Ward" },
  copy: ENROLL_COPY,
});
