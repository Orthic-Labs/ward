import { useState } from "react";
import { Button, ConfirmDialog, Field, Notice, Textarea } from "@rightkit/react-shell/react";
import { DETAIL } from "../copy/detail";
import { copySecret } from "../lib/clipboard";
import { useRecoveryCodes, type ItemSummary } from "@rightkit/vault-ui";
import { explain, records } from "../lib/clients";
import { useVaultGuard } from "../lib/session";

const T = DETAIL.recovery;

const WORDS = { taken: T.taken, replaced: T.replaced, copied: DETAIL.copySecretNote };

/**
 * One-time recovery codes of one item. Taking a code consumes it: the engine marks it used and returns it once, and
 * this view holds it only until Hide or unmount. Replacing the list is a whole-list write and asks for the new codes
 * one per line; the engine checks the item revision.
 */
export default function RecoveryCodes({ item, onChanged }: { item: ItemSummary; onChanged: () => void }) {
  const guard = useVaultGuard();
  const [{ status, note, taken, editing, draft }, codes] = useRecoveryCodes({ records, guard, explain, copySecret, words: WORDS, onChanged }, item);
  const [confirmTake, setConfirmTake] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);

  const take = () => { setConfirmTake(false); codes.take(item); };
  const save = () => { setConfirmSave(false); codes.save(item); };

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
          <Button variant="ghost" size="sm" data-testid="recovery-copy" onClick={codes.copy}>{DETAIL.copy}</Button>
          <Button variant="ghost" size="sm" data-testid="recovery-hide" onClick={codes.hide}>{T.hideCode}</Button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" data-testid="recovery-take" disabled={!left || left.left === 0} onClick={() => setConfirmTake(true)}>{T.take}</Button>
        <Button variant="ghost" size="sm" data-testid="recovery-replace-open" onClick={codes.toggleEditing} aria-expanded={editing}>{T.replace}</Button>
      </div>
      {editing ? (
        <div className="flex flex-col gap-2">
          <Field label={T.replaceLabel} note={T.replaceNote}>
            {(f) => (<Textarea {...f} data-testid="recovery-codes-input" rows={5} spellCheck={false} autoComplete="off" value={draft} onChange={(e) => codes.setDraft(e.target.value)} />)}
          </Field>
          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" data-testid="recovery-codes-save" disabled={!codes.ready()} onClick={() => setConfirmSave(true)}>{T.save}</Button>
            <Button variant="ghost" size="sm" data-testid="recovery-codes-cancel" onClick={codes.cancel}>{DETAIL.cancel}</Button>
          </div>
        </div>
      ) : null}
      {confirmTake ? <ConfirmDialog title={T.takeTitle} description={T.takeBody} confirmLabel={T.take} cancelLabel={DETAIL.cancel} onConfirm={take} onCancel={() => setConfirmTake(false)} /> : null}
      {confirmSave ? <ConfirmDialog danger title={T.replaceTitle} description={T.replaceBody} confirmLabel={T.save} cancelLabel={DETAIL.cancel} onConfirm={save} onCancel={() => setConfirmSave(false)} /> : null}
    </section>
  );
}
