import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { createVaultSession, type SessionState, type VaultSession } from "@rightkit/vault-web";
import { enrollClient } from "../enroll/client";
import { LOCK_CHANNEL, VaultCallError, newVaultClient } from "../lib/vault-web";
import { COPY } from "./copy";
import { clearIfOurs } from "./clipboard";

/** Auto-lock after this long without input (03_Web_Vault.md section 5.6). */
export const AUTO_LOCK_MS = 5 * 60_000;

type Session = SessionState & Pick<VaultSession, "call" | "opened" | "hold" | "lock" | "unlock" | "resumed">;

const Ctx = createContext<Session | undefined>(undefined);

export const useSession = (): Session => {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
};

/** A readable message for an error from the worker. Never shows anything but our own wording. */
export function messageOf(error: unknown): string {
  if (!(error instanceof VaultCallError)) return COPY.web.errorGeneric;
  switch (error.code) {
    case "unlock_failed": return COPY.unlock.wrong;
    case "kdf_unsupported": return COPY.web.kdfUnsupported;
    case "memory": return COPY.web.memory;
    case "unavailable": case "blocked": return COPY.web.storageBlocked;
    case "locked": return COPY.vault.lockedNote;
    default: return error.message || COPY.web.errorGeneric;
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  // The state machine is the package's. This names the worker, the idle time, the tab channel and the wording.
  const [session] = useState(() =>
    createVaultSession({
      client: newVaultClient(),
      idleMs: AUTO_LOCK_MS,
      channel: LOCK_CHANNEL,
      idleReason: COPY.web.lockedIdle,
      beforeLock: clearIfOurs,
      recovery: { pending: () => enrollClient.call("recovery_pending", {}), end: () => enrollClient.stop() },
    }),
  );
  const state = useSyncExternalStore(session.subscribe, session.getState);
  useEffect(() => session.start(), [session]);

  const value = useMemo<Session>(() => {
    const { call, opened, hold, lock, unlock, resumed } = session;
    return { ...state, call, opened, hold, lock, unlock, resumed };
  }, [session, state]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
