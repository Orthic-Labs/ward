import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from "react";
import { isLocked } from "@rightkit/vault-ui";

interface VaultSession {
  /** The engine said `locked`: drop what the window holds and show the unlock screen. */
  onLocked: () => void;
}

const Session = createContext<VaultSession>({ onLocked: () => undefined });

export function VaultSessionProvider({ onLocked, children }: { onLocked: () => void; children: ReactNode }) {
  return <Session.Provider value={{ onLocked }}>{children}</Session.Provider>;
}

/** An engine refusal reads `code: words`. People see the words; the code stays on the error for the views that match it. */
export const errorText = (e: unknown): string => {
  const words = (e instanceof Error ? e.message : String(e)).replace(/^[a-z_]+: /, "");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * Run an engine call for a view. A `locked` refusal sends the whole window back to the unlock screen; any other
 * failure goes to `fail` (a message to show) and the call resolves to `undefined`.
 */
export function useVaultGuard() {
  const { onLocked } = useContext(Session);
  // The guard keeps one identity for the life of the view, so effects that depend on it run once. The latest
  // `onLocked` is read from a ref that an effect refreshes, so a parent re-render never changes the guard.
  const lockedRef = useRef(onLocked);
  useEffect(() => {
    lockedRef.current = onLocked;
  }, [onLocked]);
  return useCallback(async <T,>(work: () => Promise<T>, fail?: (message: string) => void): Promise<T | undefined> => {
    try {
      return await work();
    } catch (e) {
      if (isLocked(e)) lockedRef.current();
      else fail?.(errorText(e));
      return undefined;
    }
  }, []);
}
