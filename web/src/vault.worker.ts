// The vault worker. The app's entry for @rightkit/vault-web: it loads the generated wasm package once, binds it to the
// package's typed boundary and starts the package's command set on IndexedDB. Nothing about the vault is decided here.
import { bindVaultWasm, normalizeSyncOrigin, openIndexedDb, startVaultWorker, type VaultWorkerScope, type WasmBindings } from "@rightkit/vault-web";
import init, * as rp from "rp-wasm";
import { EXPECTED_SYNC_WORKER_HASHES } from "virtual:sync-worker-hashes";
import { CLOUDFLARE_CLIENT_ID, redirectUri } from "./onboarding/config";
import { DB_BLOCKED_MESSAGE, DB_NAME, ENROLL_DB_NAME } from "./lib/product";

const syncOrigin = normalizeSyncOrigin(import.meta.env["VITE_SYNC_ORIGIN"] as string | undefined);
const storage = indexedDB;

startVaultWorker({
  scope: self as unknown as VaultWorkerScope,
  wasm: bindVaultWasm(async () => {
    await init();
    return rp as unknown as WasmBindings;
  }),
  openBackend: () => openIndexedDb(storage, { name: DB_NAME, blocked: DB_BLOCKED_MESSAGE }),
  enrollDatabase: { factory: storage, name: ENROLL_DB_NAME },
  signUp: {
    cloudflareClientId: CLOUDFLARE_CLIENT_ID,
    redirectUri: redirectUri(self.location.origin),
    workerHashesJson: JSON.stringify(EXPECTED_SYNC_WORKER_HASHES ?? {}),
  },
  ...(syncOrigin === undefined ? {} : { syncOrigin }),
});
