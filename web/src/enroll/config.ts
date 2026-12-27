/**
 * True now that `web/src/vault.worker.ts` passes `enrollDatabase` to `@rightkit/vault-web` `startVaultWorker` (which
 * serves `unlock_prf`) and `UnlockScreen.tsx` binds `createPrfUnlock`. Requires the `@rightkit/vault-web` release with
 * `unlock_prf`, `VaultWorkerDeps.enrollDatabase`, `VaultSession.unlockPrf`, `createPrfUnlock`, and `DEFAULT_AUTO_LOCK_MS`.
 */
export const PRF_UNLOCK_WIRED = true;
