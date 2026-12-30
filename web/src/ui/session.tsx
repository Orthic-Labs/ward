import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { createBackgroundSync, createSyncPass, createVaultSession, describeVaultError, type LockGuardLike, type SessionState, type SyncTimerLike, type VaultSession } from "@rightkit/vault-web";
import { enrollClient } from "../enroll/client";
import { ENROLL_MESSAGES } from "../enroll/messages";
import { revocation } from "../enroll/revocation";
import { LOCK_CHANNEL, newVaultClient } from "../lib/vault-web";
import { COPY } from "./copy";
import { clearIfOurs } from "./clipboard";

type Session = SessionState &
  Pick<VaultSession, "call" | "opened" | "lock" | "unlock" | "unlockPrf"> & {
    /** Moves when the list may have changed: a save here, or a background sync. */
    readonly revision: number;
    readonly changed: () => void;
    /** The sync address this vault is set up with, or null. */
    readonly syncAddress: string | null;
    /** What the last background sync meant. */
    readonly syncOutcome: string | undefined;
    /** A removed device still holds the old root key. */
    readonly rotationOwed: boolean;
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

export function SessionProvider({ guard, timer, children }: { guard: LockGuardLike; timer: SyncTimerLike; children: ReactNode }) {
  // When to lock and when to sync are the wasm package's rules. This names the worker, the tab channel and the wording.
  const [session] = useState(() =>
    createVaultSession({
      client: newVaultClient(),
      guard,
      channel: LOCK_CHANNEL,
      idleReason: COPY.web.lockedIdle,
      beforeLock: clearIfOurs,
      enroll: enrollClient,
    }),
  );
  const [pass] = useState(() => createSyncPass({ call: session.call, revocation, lock: () => session.lock(), describe: messageOf }));
  const [background] = useState(() =>
    createBackgroundSync(timer, async () => {
      await pass.run();
      return pass.getState().outcome ?? "failed";
    }),
  );
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const synced = useSyncExternalStore(pass.subscribe, pass.getState);
  const [revision, setRevision] = useState(0);
  const [syncAddress, setSyncAddress] = useState<string | null>(null);
  useEffect(() => session.start(), [session]);

  useEffect(() => {
    if (state.phase !== "unlocked") {
      setSyncAddress(null);
      return;
    }
    let active = true;
    void session.call("status", {}).then(({ syncAddress: address }) => {
      if (!active || address === undefined) return;
      setSyncAddress(address);
      background.start();
    }, () => {});
    return () => {
      active = false;
      background.stop();
    };
  }, [state.phase, session, background]);

  useEffect(() => {
    if (synced.outcome === "done") setRevision((r) => r + 1);
  }, [synced]);

  const value = useMemo<Session>(() => {
    const { call, opened, lock, unlock, unlockPrf } = session;
    const changed = () => {
      setRevision((r) => r + 1);
      background.changed();
    };
    return { ...state, call, opened, lock, unlock, unlockPrf, revision, changed, syncAddress, syncOutcome: synced.outcome, rotationOwed: synced.rotationOwed };
  }, [session, background, state, revision, syncAddress, synced.outcome, synced.rotationOwed]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
