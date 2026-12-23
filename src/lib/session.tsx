import { createContext, useContext, type ReactNode } from "react";
import { useViewGuard } from "@rightkit/vault-ui";

export { errorText } from "@rightkit/vault-ui";

interface VaultSession {
  /** The engine said `locked`: drop what the window holds and show the unlock screen. */
  onLocked: () => void;
}

const Session = createContext<VaultSession>({ onLocked: () => undefined });

export function VaultSessionProvider({ onLocked, children }: { onLocked: () => void; children: ReactNode }) {
  return <Session.Provider value={{ onLocked }}>{children}</Session.Provider>;
}

/** The vault guard of this window: a `locked` refusal goes to the session, any other to the caller. */
export function useVaultGuard() {
  return useViewGuard(useContext(Session).onLocked);
}
