import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ConfirmDialog, EmptyState, Notice } from "@rightkit/react-shell/react";
import { LIST } from "../copy/list";
import { kindLabel, type TrashedItem } from "@rightkit/vault-ui";
import { KIND_NAMES, trash } from "../lib/clients";
import { useVaultGuard } from "../lib/session";

const T = LIST.trash;

/**
 * Deleted items, newest first as the engine lists them. Restore puts one item back in its vault. Purge removes the
 * items whose 30 days in the trash have ended (the engine has no purge for one item); it asks first. Names and dates
 * only: no secret value is read here.
 */
export default function TrashView({ onChanged }: { onChanged: () => void }) {
  const guard = useVaultGuard();
  const [entries, setEntries] = useState<readonly TrashedItem[] | undefined>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [purgeAsk, setPurgeAsk] = useState(false);
  // Replies to a request that has been overtaken are dropped.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    const found = await guard(() => trash.list(), () => setError(T.loadFailed));
    if (mine !== latest.current || found === undefined) return;
    setError("");
    setEntries(found);
  }, [guard]);

  useEffect(() => { void load(); }, [load]);

  const restore = async (id: string) => {
    setBusy(true); setNotice(""); setError("");
    const done = await guard(() => trash.restore(id), () => setError(T.actionFailed));
    setBusy(false);
    if (done === undefined) return;
    setNotice(T.restored);
    onChanged();
    await load();
  };

  const purge = async () => {
    setPurgeAsk(false);
    setBusy(true); setNotice(""); setError("");
    const result = await guard(() => trash.purgeExpired(), () => setError(T.actionFailed));
    setBusy(false);
    if (result === undefined) return;
    setNotice(T.purged(result.purged));
    if (result.purged > 0) onChanged();
    await load();
  };

  return (
    <div className="mx-auto flex h-full min-h-0 max-w-3xl flex-col gap-4 overflow-y-auto p-6" data-testid="trash-view">
      <header className="flex flex-col gap-1">
        <h1 className="m-0 text-xl font-semibold">{T.title}</h1>
        <p className="rp-muted m-0 text-sm">{T.intro}</p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rp-muted text-sm" data-testid="trash-count" role="status">{entries ? T.count(entries.length) : ""}</span>
        <Button variant="secondary" size="sm" data-testid="trash-purge" disabled={busy || entries === undefined} onClick={() => setPurgeAsk(true)}>{T.purge}</Button>
      </div>

      {notice ? <Notice tone="ok" data-testid="trash-notice">{notice}</Notice> : null}
      {error ? <Notice tone="bad" data-testid="trash-error">{error}</Notice> : null}

      {entries === undefined ? (
        error ? null : <p className="rp-muted m-0 text-sm">{LIST.list.searching}</p>
      ) : entries.length === 0 ? (
        <EmptyState title={T.empty}>{T.emptyBody}</EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" data-testid="trash-list">
          {entries.map(({ item, trashed_at }) => (
            <li key={item.id} className="rp-line flex items-center gap-3 border-b px-2 py-3" data-testid="trash-row" data-item-id={item.id}>
              <span className="rp-glyph" aria-hidden="true">{item.title.slice(0, 1)}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{item.title}</div>
                <div className="rp-muted truncate text-sm">
                  {item.username ?? kindLabel(item.kind, KIND_NAMES)} · {T.deletedOn(new Date(trashed_at * 1000).toLocaleDateString())}
                </div>
              </div>
              <Button variant="ghost" size="sm" data-testid="trash-restore" aria-label={`${T.restore}: ${item.title}`} disabled={busy} onClick={() => void restore(item.id)}>{T.restore}</Button>
            </li>
          ))}
        </ul>
      )}

      {purgeAsk ? (
        <ConfirmDialog
          title={T.purgeTitle}
          description={T.purgeBody}
          confirmLabel={T.purgeConfirm}
          cancelLabel={T.cancel}
          danger
          onConfirm={() => void purge()}
          onCancel={() => setPurgeAsk(false)}
        />
      ) : null}
    </div>
  );
}
