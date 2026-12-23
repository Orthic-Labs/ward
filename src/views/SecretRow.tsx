import { useState } from "react";
import { Button } from "@rightkit/react-shell/react";
import { COPY } from "../copy";
import { DETAIL } from "../copy/detail";
import { copySecret } from "../lib/clipboard";
import { secretLabel, useTimedSecret } from "@rightkit/vault-ui";
import { records } from "../lib/clients";
import { useVaultGuard } from "../lib/session";

const T = DETAIL;

/**
 * One secret field of one item. Masked until the user presses Reveal, which asks the engine for this one field.
 * The value is in this component's state only while shown (20 s, Hide, window hidden, unmount), and Copy fetches it,
 * hands it to the clipboard and drops it without ever rendering it.
 */
export default function SecretRow({ id, field }: { id: string; field: string }) {
  const guard = useVaultGuard();
  const { value, secondsLeft, show, hide } = useTimedSecret();
  const [note, setNote] = useState("");
  const revealed = value !== undefined;
  const label = secretLabel(field, COPY.vault.password);

  const toggle = () => {
    setNote("");
    if (revealed) { hide(); return; }
    void guard(() => show(() => records.reveal(id, field)), setNote);
  };
  const copy = () => {
    setNote("");
    void guard(async () => {
      await copySecret(() => records.reveal(id, field));
      setNote(T.copySecretNote);
    }, setNote);
  };

  return (
    <div className="rp-line flex items-center gap-3 px-4 py-3" data-testid={`secret-row-${field}`}>
      <div className="min-w-0 flex-1">
        <div className="rp-muted text-xs">{label}</div>
        <div className="rp-mono break-all" data-testid={`secret-${field}`} data-state={revealed ? "revealed" : "hidden"}>{revealed ? value : T.hidden}</div>
        {revealed ? <div className="rp-faint text-xs" data-testid={`secret-timer-${field}`}>{T.revealIn} {secondsLeft}{T.seconds}</div> : null}
        {note ? <div className="rp-muted text-xs" role="status" data-testid={`secret-note-${field}`}>{note}</div> : null}
      </div>
      <Button variant="ghost" size="sm" data-testid={`reveal-${field}`} aria-label={`${revealed ? T.hide : T.reveal}: ${label}`} aria-pressed={revealed} onClick={toggle}>{revealed ? T.hide : T.reveal}</Button>
      <Button variant="ghost" size="sm" data-testid={`copy-${field}`} aria-label={`${T.copy}: ${label}`} onClick={copy}>{T.copy}</Button>
    </div>
  );
}
