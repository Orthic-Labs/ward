import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@rightkit/react-shell/react";
import { FORM } from "../copy/form";

export interface LeaveWords { title: string; body: string; leave: string; stay: string }

const TYPED: LeaveWords = { title: FORM.leaveTitle, body: FORM.leaveBody, leave: FORM.leaveDiscard, stay: FORM.leaveStay };

interface Unsaved {
  /** Something was typed in the open form, or `words` say what else would be lost. */
  touch: (words?: LeaveWords) => void;
  /** The form was saved, or closed. */
  clear: () => void;
  /** Goes on at once, or asks first while something typed is not saved. */
  leave: (go: () => void) => void;
  /** Something would be lost now. */
  pending: () => boolean;
}

const Context = createContext<Unsaved>({ touch: () => undefined, clear: () => undefined, leave: (go) => go(), pending: () => false });

export const useUnsaved = (): Unsaved => useContext(Context);

/** Asks before a click elsewhere throws away what was typed or is shown only once. A lock does not ask: it drops everything, as it must. */
export function UnsavedProvider({ children }: { children: ReactNode }) {
  const touched = useRef<LeaveWords | undefined>(undefined);
  const [waiting, setWaiting] = useState<{ go: () => void; words: LeaveWords }>();
  const unsaved = useMemo<Unsaved>(() => ({
    touch: (words = TYPED) => { touched.current = words; },
    clear: () => { touched.current = undefined; },
    leave: (go) => { if (touched.current) setWaiting({ go, words: touched.current }); else go(); },
    pending: () => touched.current !== undefined,
  }), []);
  return (
    <Context.Provider value={unsaved}>
      {children}
      {waiting ? (
        <ConfirmDialog
          title={waiting.words.title}
          description={waiting.words.body}
          confirmLabel={waiting.words.leave}
          cancelLabel={waiting.words.stay}
          danger
          onConfirm={() => { touched.current = undefined; setWaiting(undefined); waiting.go(); }}
          onCancel={() => setWaiting(undefined)}
        />
      ) : null}
    </Context.Provider>
  );
}
