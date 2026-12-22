import { useEffect, useState } from "react";
import { Button, ConfirmDialog, Field, Notice, Textarea } from "@rightkit/react-shell/react";
import { DETAIL } from "../copy/detail";
import { copySecret } from "../lib/clipboard";
import type { RecoveryCodeStatus, ItemSummary } from "@rightkit/vault-ui";
import { records, runAction } from "../lib/clients";
import { useVaultGuard } from "../lib/session";

const T = DETAIL.recovery;

/**
 * One-time recovery codes of one item. Taking a code consumes it: the engine marks it used and returns it once, and
 * this view holds it only until Hide or unmount. Replacing the list is a whole-list write and asks for the new codes
 * one per line; the engine checks the item revision.
 */
export default function RecoveryCodes({ item, onChanged }: { item: ItemSummary; onChanged: () => void }) {
  const guard = useVaultGuard();
  const [status, setStatus] = useState<RecoveryCodeStatus | "failed" | undefined>();
  const [note, setNote] = useState("");
  const [taken, setTaken] = useState<string | undefined>();
  const [confirmTake, setConfirmTake] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [confirmSave, setConfirmSave] = useState(false);

  useEffect(() => {
    let live = true;
    void guard(() => records.recoveryCodes.status(item.id), () => { if (live) setStatus("failed"); }).then((next) => {
      if (live && next) setStatus(next);
    });
    return () => { live = false; };
  }, [guard, item.id, item.revision]);

  const take = () => {
    setConfirmTake(false);
    runAction(guard, async () => {
      const code = await records.recoveryCodes.take(item.id, item.revision);
      setTaken(code);
      onChanged();
      return T.taken;
    }, setNote);
  };

  const copyTaken = (code: string) => runAction(guard, async () => {
    await copySecret(code);
    return DETAIL.copySecretNote;
  }, setNote);

  const save = () => {
    const codes = draft;
    runAction(guard, async () => {
      const next = await records.recoveryCodes.replace(item.id, item.revision, codes);
      setStatus(next);
      setDraft("");
      setEditing(false);
      onChanged();
      return T.replaced;
    }, setNote);
  };

  const left = typeof status === "object" ? status : undefined;

  return (
    <section className="rp-panel flex flex-col gap-2 p-4" aria-labelledby={`recovery-title-${item.id}`} data-testid="recovery-codes">
      <h2 id={`recovery-title-${item.id}`} className="m-0 text-base font-semibold">{T.title}</h2>
      <p className="rp-muted m-0 text-sm">{T.intro}</p>
      {status === undefined ? <span className="rp-muted text-sm">…</span> : null}
      {status === "failed" ? <Notice tone="bad" data-testid="recovery-failed">{T.failed}</Notice> : null}
      {left ? (
        <div className="rp-muted text-sm" data-testid="recovery-status">
          {left.left > 0 ? T.left(left.left, left.total) : T.none}
        </div>
      ) : null}
      {note ? <div role="status" className="rp-muted text-xs" data-testid="recovery-note">{note}</div> : null}
      {taken !== undefined ? (
        <div className="rp-line flex items-center gap-3 border-t pt-3" data-testid="recovery-taken">
          <div className="min-w-0 flex-1">
            <div className="rp-muted text-xs">{T.codeLabel}</div>
            <div className="rp-mono break-all" data-testid="recovery-code-value">{taken}</div>
          </div>
          <Button variant="ghost" size="sm" data-testid="recovery-copy" onClick={() => copyTaken(taken)}>{DETAIL.copy}</Button>
          <Button variant="ghost" size="sm" data-testid="recovery-hide" onClick={() => setTaken(undefined)}>{T.hideCode}</Button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" data-testid="recovery-take" disabled={!left || left.left === 0} onClick={() => setConfirmTake(true)}>{T.take}</Button>
        <Button variant="ghost" size="sm" data-testid="recovery-replace-open" onClick={() => { setEditing(!editing); setNote(""); }} aria-expanded={editing}>{T.replace}</Button>
      </div>
      {editing ? (
        <div className="flex flex-col gap-2">
          <Field label={T.replaceLabel} note={T.replaceNote}>
            {(f) => (<Textarea {...f} data-testid="recovery-codes-input" rows={5} spellCheck={false} autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)} />)}
          </Field>
          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" data-testid="recovery-codes-save" disabled={draft.trim() === ""} onClick={() => setConfirmSave(true)}>{T.save}</Button>
            <Button variant="ghost" size="sm" data-testid="recovery-codes-cancel" onClick={() => { setEditing(false); setDraft(""); }}>{DETAIL.cancel}</Button>
          </div>
        </div>
      ) : null}
      {confirmTake ? <ConfirmDialog title={T.takeTitle} description={T.takeBody} confirmLabel={T.take} cancelLabel={DETAIL.cancel} onConfirm={take} onCancel={() => setConfirmTake(false)} /> : null}
      {confirmSave ? <ConfirmDialog danger title={T.replaceTitle} description={T.replaceBody} confirmLabel={T.save} cancelLabel={DETAIL.cancel} onConfirm={() => { setConfirmSave(false); save(); }} onCancel={() => setConfirmSave(false)} /> : null}
    </section>
  );
}
