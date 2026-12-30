import { useEffect, useRef } from "react";

/** The person's own acts in this window reach the engine at most this often. */
const TELL_EVERY_MS = 60_000;

/**
 * What the person does in the window, for the two things the engine cannot see from its calls alone:
 * - Typing and clicking hold off the idle lock (`tell`), so a long note is not lost while it is being written.
 * - A vault that another device or a browser changed is read again (`refresh`) on the person's next act, or when they come
 *   back to the window. Never by itself: reading the list counts as use and would keep an unattended vault open.
 */
export function usePresence({ enabled, mark, tell, refresh }: { enabled: boolean; mark: unknown; tell: () => void; refresh: () => void }) {
  const calls = useRef({ tell, refresh });
  useEffect(() => { calls.current = { tell, refresh }; }, [tell, refresh]);
  const seen = useRef(mark);
  const latest = useRef(mark);
  useEffect(() => { latest.current = mark; }, [mark]);
  useEffect(() => {
    if (!enabled) return undefined;
    seen.current = latest.current;
    let told = Date.now();
    const read = () => { seen.current = latest.current; told = Date.now(); calls.current.refresh(); };
    const act = () => {
      if (seen.current !== latest.current) read();
      else if (Date.now() - told >= TELL_EVERY_MS) { told = Date.now(); calls.current.tell(); }
    };
    window.addEventListener("focus", read);
    window.addEventListener("pointerdown", act, true);
    window.addEventListener("keydown", act, true);
    return () => {
      window.removeEventListener("focus", read);
      window.removeEventListener("pointerdown", act, true);
      window.removeEventListener("keydown", act, true);
    };
  }, [enabled]);
}
