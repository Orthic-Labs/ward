// The vault worker. The app's entry for @rightkit/vault-web: it loads the generated wasm package once, binds it to the
// package's typed boundary and starts the package's command set on IndexedDB (including `unlock_prf` over the enroll
// store). Nothing about the vault is decided here.
import { bindVaultWasm, normalizeSyncOrigin, openIndexedDb, startVaultWorker, type VaultWorkerScope, type WasmBindings } from "@rightkit/vault-web";
import init, * as rp from "rp-wasm";
import { DB_BLOCKED_MESSAGE, DB_NAME, ENROLL_DB_NAME } from "./lib/product";

// The sync origin is build-time configuration (`VITE_SYNC_ORIGIN`, a bare https origin). Unset, the sync and recovery
// commands refuse with a fixed message; the vault itself works offline.
const syncOrigin = normalizeSyncOrigin(import.meta.env["VITE_SYNC_ORIGIN"] as string | undefined);
const storage = indexedDB;

startVaultWorker({
  scope: self as unknown as VaultWorkerScope,
  // The package's module type is the generated module's ABI 5 surface.
  wasm: bindVaultWasm(async () => {
    await init();
    return rp as unknown as WasmBindings;
  }),
  openBackend: () => openIndexedDb(storage, { name: DB_NAME, blocked: DB_BLOCKED_MESSAGE }),
  enrollDatabase: { factory: storage, name: ENROLL_DB_NAME },
  ...(syncOrigin === undefined ? {} : { syncOrigin }),
});
