import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@rightkit/react-shell/react";
import { FORM } from "../copy/form";

interface Unsaved {
  /** Something was typed in the open form. */
  touch: () => void;
  /** The form was saved, or closed. */
  clear: () => void;
  /** Goes on at once, or asks first while something typed is not saved. */
  leave: (go: () => void) => void;
}

const Context = createContext<Unsaved>({ touch: () => undefined, clear: () => undefined, leave: (go) => go() });

export const useUnsaved = (): Unsaved => useContext(Context);

/** Asks before a click elsewhere throws away what was typed. A lock does not ask: it drops everything, as it must. */
export function UnsavedProvider({ children }: { children: ReactNode }) {
  const touched = useRef(false);
  const [waiting, setWaiting] = useState<{ go: () => void }>();
  const unsaved = useMemo<Unsaved>(() => ({
    touch: () => { touched.current = true; },
    clear: () => { touched.current = false; },
    leave: (go) => { if (touched.current) setWaiting({ go }); else go(); },
  }), []);
  return (
    <Context.Provider value={unsaved}>
      {children}
      {waiting ? (
        <ConfirmDialog
          title={FORM.leaveTitle}
          description={FORM.leaveBody}
          confirmLabel={FORM.leaveDiscard}
          cancelLabel={FORM.leaveStay}
          danger
          onConfirm={() => { touched.current = false; setWaiting(undefined); waiting.go(); }}
          onCancel={() => setWaiting(undefined)}
        />
      ) : null}
    </Context.Provider>
  );
}
