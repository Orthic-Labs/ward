// The UI thread's handle on the vault. Every vault command goes through `VaultClient` from @rightkit/vault-web; the
// worker script is src/vault.worker.ts. Locking terminates that worker, which discards keys, the search index and the
// wasm heap. Nothing here holds a key or a plaintext value.
import { createTrustedWorker, VaultClient } from "@rightkit/vault-web";
import vaultWorkerUrl from "../vault.worker.ts?worker&url";

export {
  VaultCallError,
  isLockedError,
  type CommandMap,
  type CommandName,
  type WorkerStatus,
} from "@rightkit/vault-web";

export { LOCK_CHANNEL } from "./product";

/** Creates the dedicated vault worker through the cached Trusted Types worker policy. */
export const createVaultWorker = (): Worker =>
  createTrustedWorker(vaultWorkerUrl, { type: "module", name: "ward-vault" });

/** A new client for one session. The session provider creates one and keeps it for the life of the page. */
export const newVaultClient = (): VaultClient => new VaultClient(createVaultWorker);
