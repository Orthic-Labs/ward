import { useEffect, useState } from "react";
import { Button, ConfirmDialog, EmptyState, Notice } from "@rightkit/react-shell/react";
import { DETAIL } from "../copy/detail";
import { pickFile, pickSave } from "../lib/files";
import { EngineError } from "../lib/engine";
import { attachmentAdd, attachmentRemove, attachmentSave, attachments, runAction, type AttachmentInfo } from "../lib/records";
import { useVaultGuard } from "../lib/session";
import type { ItemSummary } from "../lib/vault";

const T = DETAIL.attachments;

/** A save that found a file already at the chosen place, waiting for the user to choose Replace. */
interface PendingReplace {
  attachment: string;
  path: string;
}

/**
 * Files sealed inside one item. Adding seals a file the user picks; saving writes a sealed file back out to a place the
 * user picks. The sealed bytes stay in the engine's private folder. Removing needs a confirm.
 */
export default function Attachments({ item, onChanged }: { item: ItemSummary; onChanged: () => void }) {
  const guard = useVaultGuard();
  const [list, setList] = useState<AttachmentInfo[] | "failed" | undefined>();
  const [note, setNote] = useState("");
  const [pending, setPending] = useState<PendingReplace | undefined>();
  const [confirmRemove, setConfirmRemove] = useState<AttachmentInfo | undefined>();
  const [confirmReplace, setConfirmReplace] = useState(false);

  useEffect(() => {
    let live = true;
    void guard(() => attachments(item.id), () => { if (live) setList("failed"); }).then((next) => {
      if (live && next) setList(next);
    });
    return () => { live = false; };
  }, [guard, item.id, item.revision]);

  const add = () => runAction(guard, async () => {
    const path = await pickFile();
    if (!path) return undefined;
    await attachmentAdd(item.id, item.revision, path);
    onChanged();
    return T.added;
  }, setNote);

  const save = (file: AttachmentInfo) => runAction(guard, async () => {
    const path = await pickSave();
    if (!path) return undefined;
    try {
      await attachmentSave(item.id, file.id, path, false);
    } catch (e) {
      if (e instanceof EngineError && e.code === "already_exists") {
        setPending({ attachment: file.id, path });
        return DETAIL.attachments.alreadyExists;
      }
      throw e;
    }
    setPending(undefined);
    return T.saved;
  }, setNote);

  const replace = (found: PendingReplace) => runAction(guard, async () => {
    await attachmentSave(item.id, found.attachment, found.path, true);
    setPending(undefined);
    return T.saved;
  }, setNote);

  const remove = (file: AttachmentInfo) => {
    setConfirmRemove(undefined);
    runAction(guard, async () => {
      await attachmentRemove(item.id, item.revision, file.id);
      onChanged();
      return T.removed;
    }, setNote);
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
          <Button variant="ghost" size="sm" data-testid="attachment-replace" onClick={() => setConfirmReplace(true)}>{T.replace}</Button>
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
              {T.sizeKb(Math.max(1, Math.ceil(file.size / 1024)))}{file.stored ? "" : ` · ${T.notStored}`}
            </div>
          </div>
          <Button variant="ghost" size="sm" data-testid={`attachment-save-${file.id}`} aria-label={`${T.save}: ${file.name}`} disabled={!file.stored} onClick={() => void save(file)}>{T.save}</Button>
          <Button variant="ghost" size="sm" data-testid={`attachment-remove-${file.id}`} aria-label={`${T.remove}: ${file.name}`} onClick={() => setConfirmRemove(file)}>{T.remove}</Button>
        </div>
      )) : null}
      {confirmRemove ? <ConfirmDialog danger title={T.removeTitle} description={`${confirmRemove.name}. ${T.removeBody}`} confirmLabel={T.remove} cancelLabel={DETAIL.cancel} onConfirm={() => remove(confirmRemove)} onCancel={() => setConfirmRemove(undefined)} /> : null}
      {confirmReplace && pending ? <ConfirmDialog danger title={T.replaceTitle} description={T.replaceBody} confirmLabel={T.replace} cancelLabel={DETAIL.cancel} onConfirm={() => { setConfirmReplace(false); void replace(pending); }} onCancel={() => setConfirmReplace(false)} /> : null}
    </section>
  );
}
