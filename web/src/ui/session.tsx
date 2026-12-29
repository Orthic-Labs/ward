import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { createVaultSession, DEFAULT_AUTO_LOCK_MS, describeVaultError, type SessionState, type VaultSession } from "@rightkit/vault-web";
import { enrollClient } from "../enroll/client";
import { ENROLL_MESSAGES } from "../enroll/messages";
import { eraseLocalEmptyVault } from "../lib/local-vault-reset";
import { DB_BLOCKED_MESSAGE, DB_NAME, ENROLL_DB_NAME } from "../lib/product";
import { LOCK_CHANNEL, newVaultClient } from "../lib/vault-web";
import { COPY } from "./copy";
import { clearIfOurs } from "./clipboard";

type Session = SessionState &
  Pick<VaultSession, "call" | "opened" | "hold" | "lock" | "unlock" | "unlockPrf" | "resumed"> & {
    readonly resetLocalEmptyVault: () => Promise<boolean>;
  };

const Ctx = createContext<Session | undefined>(undefined);

export const useSession = (): Session => {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
};

/** A readable message for an error from the worker. Never shows anything but our own wording. */
export const messageOf = describeVaultError({
  generic: COPY.web.errorGeneric,
  wrong: COPY.unlock.wrong,
  stalePrf: ENROLL_MESSAGES.stale_prf,
  kdfUnsupported: COPY.web.kdfUnsupported,
  memory: COPY.web.memory,
  storageBlocked: COPY.web.storageBlocked,
  locked: COPY.vault.lockedNote,
});

export function SessionProvider({ children }: { children: ReactNode }) {
  // The state machine and idle timeout policy are the package's. This names the worker, the tab channel and the wording.
  const [{ client, session }] = useState(() => {
    const client = newVaultClient();
    const session = createVaultSession({
      client,
      idleMs: DEFAULT_AUTO_LOCK_MS,
      channel: LOCK_CHANNEL,
      idleReason: COPY.web.lockedIdle,
      beforeLock: clearIfOurs,
      // A lock ends any passkey or pairing session held in the enroll worker, and an unfinished recovery is read from it.
      enroll: enrollClient,
    });
    return { client, session };
  });
  const state = useSyncExternalStore(session.subscribe, session.getState);
  useEffect(() => session.start(), [session]);

  const value = useMemo<Session>(() => {
    const { call, opened, hold, lock, unlock, unlockPrf, resumed } = session;
    const resetLocalEmptyVault = () =>
      eraseLocalEmptyVault(
        () => {
          client.lock();
          enrollClient.stop();
        },
        globalThis.indexedDB,
        { dbName: DB_NAME, enrollDbName: ENROLL_DB_NAME, blockedMessage: DB_BLOCKED_MESSAGE },
      );
    return { ...state, call, opened, hold, lock, unlock, unlockPrf, resumed, resetLocalEmptyVault };
  }, [client, session, state]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
