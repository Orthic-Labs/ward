import { useState } from "react";
import { Button, ConfirmDialog, EmptyState, Notice } from "@rightkit/react-shell/react";
import { DETAIL } from "../copy/detail";
import { pickFile, pickSave } from "../lib/files";
import { useVaultGuard, attachmentSizeKb, useItemAttachments, type ItemSummary } from "@rightkit/vault-ui";
import { records, REFUSAL_WORDS, sync } from "../lib/clients";

const T = DETAIL.attachments;

/**
 * Files sealed inside one item. Adding seals a file the user picks; saving writes a sealed file back out to a place the
 * user picks. The sealed bytes stay in the engine's private folder. Removing needs a confirm.
 */
export default function Attachments({ item, onChanged, onSynced }: { item: ItemSummary; onChanged: () => void; onSynced: () => void }) {
  const [syncing, setSyncing] = useState(false);
  const [syncProblem, setSyncProblem] = useState("");
  const guard = useVaultGuard();
  const { list, note, pending, confirmRemove, confirmReplace, add, save, askReplace, cancelReplace, replace, askRemove, cancelRemove, remove } = useItemAttachments({
    attachments: records.attachments,
    guard,
    id: item.id,
    revision: item.revision,
    pickFile,
    pickSave,
    onChanged,
    words: { added: T.added, saved: T.saved, removed: T.removed, refusals: REFUSAL_WORDS },
  });

  const away = Array.isArray(list) && list.some((file) => !file.stored);
  const fetchAgain = () => {
    setSyncing(true);
    setSyncProblem("");
    void guard(() => sync.now(), () => setSyncProblem(T.syncFailed)).then((done) => { setSyncing(false); if (done) onSynced(); });
  };
  return (
    <section className="rp-panel flex flex-col gap-2 p-4" aria-labelledby={`files-title-${item.id}`} data-testid="item-attachments">
      <div className="flex items-center gap-3">
        <h2 id={`files-title-${item.id}`} className="m-0 flex-1 text-base font-semibold">{T.title}</h2>
        <Button variant="secondary" size="sm" data-testid="attachment-add" onClick={add}>{T.add}</Button>
      </div>
      {note ? <div role="status" className="rp-muted text-xs" data-testid="attachment-note">{note}</div> : null}
      {pending ? (
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" data-testid="attachment-replace" onClick={askReplace}>{T.replace}</Button>
        </div>
      ) : null}
      {list === undefined ? <span className="rp-muted text-sm">…</span> : null}
      {list === "failed" ? <Notice tone="bad" data-testid="attachments-failed">{T.failed}</Notice> : null}
      {Array.isArray(list) && list.length === 0 ? <EmptyState title={T.empty}>{T.emptyBody}</EmptyState> : null}
      {Array.isArray(list) ? list.map((file) => (
        <div key={file.id} className="rp-line flex items-center gap-3 border-t py-3 first:border-t-0" data-testid={`attachment-row-${file.id}`}>
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium" data-testid={`attachment-name-${file.id}`}>{file.name}</div>
            <div className="rp-muted text-xs">
              {T.sizeKb(attachmentSizeKb(file.size))}{file.stored ? "" : ` · ${T.notStored}`}
            </div>
          </div>
          <Button variant="ghost" size="sm" data-testid={`attachment-save-${file.id}`} aria-label={`${T.save}: ${file.name}`} disabled={!file.stored} onClick={() => void save(file)}>{T.save}</Button>
          <Button variant="ghost" size="sm" data-testid={`attachment-remove-${file.id}`} aria-label={`${T.remove}: ${file.name}`} onClick={() => askRemove(file)}>{T.remove}</Button>
        </div>
      )) : null}
      {away ? <Notice tone={syncProblem ? "bad" : "info"} data-testid="attachments-away" action={<Button variant="secondary" size="sm" data-testid="attachments-sync" disabled={syncing} onClick={fetchAgain}>{syncing ? T.syncing : T.sync}</Button>}>{syncProblem || T.awayBody}</Notice> : null}
      {confirmRemove ? <ConfirmDialog danger title={T.removeTitle} description={`${confirmRemove.name}. ${T.removeBody}`} confirmLabel={T.remove} cancelLabel={DETAIL.cancel} onConfirm={remove} onCancel={cancelRemove} /> : null}
      {confirmReplace && pending ? <ConfirmDialog danger title={T.replaceTitle} description={T.replaceBody} confirmLabel={T.replace} cancelLabel={DETAIL.cancel} onConfirm={replace} onCancel={cancelReplace} /> : null}
    </section>
  );
}
