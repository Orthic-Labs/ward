import { useCallback, useEffect, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { shell } from "./shell";

/** The system-wide Quick Access shortcut, as the app process holds it. `problem` says why it does not work, if so. */
export interface ShortcutState {
  chord: string;
  problem: string | null;
}

/** Asks how the shortcut stands, or moves it to `chord`. Every screen that uses this hears each answer. */
export function useShortcut(): [ShortcutState | undefined, (chord: string) => void] {
  const [state, setState] = useState<ShortcutState>();
  useEffect(() => {
    if (!shell) return;
    const stop = listen<ShortcutState>("ward://shortcut", ({ payload }) => setState(payload));
    void stop.then(() => emit("ward://shortcut-ask", {}));
    return () => void stop.then((unlisten) => unlisten());
  }, []);
  const move = useCallback((chord: string) => void emit("ward://shortcut-ask", { chord }), []);
  return [state, move];
}
