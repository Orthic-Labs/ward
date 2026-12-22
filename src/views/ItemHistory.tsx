import { useEffect, useState } from "react";
import { Button, ConfirmDialog, EmptyState, Notice } from "@rightkit/react-shell/react";
import { DETAIL } from "../copy/detail";
import { copySecret } from "../lib/clipboard";
import { runAction, shownSecrets, versionReveal, versionRestore, versions, versionsClear, type VersionInfo } from "../lib/records";
import { useTimedSecret } from "../lib/reveal";
import { useVaultGuard } from "../lib/session";
import type { ItemSummary } from "../lib/vault";

const T = DETAIL.history;

/**
 * Earlier versions of one item, newest first, as the engine lists them. Restoring makes an old version current, and
 * the engine keeps the version it replaces. A secret of an old version is fetched only on Reveal and is dropped after 20 s.
 */
export default function ItemHistory({ item, onChanged }: { item: ItemSummary; onChanged: () => void }) {
  const guard = useVaultGuard();
  const [list, setList] = useState<VersionInfo[] | "failed" | undefined>();
  const [note, setNote] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    let live = true;
    void guard(() => versions(item.id), () => { if (live) setList("failed"); }).then((next) => {
      if (live && next) setList(next);
    });
    return () => { live = false; };
  }, [guard, item.id, item.revision]);

  const restore = (version: VersionInfo) => runAction(guard, async () => {
    await versionRestore(item.id, version.revision);
    onChanged();
    return T.restored;
  }, setNote);

  const clear = () => {
    setConfirmClear(false);
    runAction(guard, async () => {
      await versionsClear(item.id);
      onChanged();
      return T.cleared;
    }, setNote);
  };

  return (
    <section className="rp-panel flex flex-col gap-2 p-4" aria-labelledby={`history-title-${item.id}`} data-testid="item-history">
      <div className="flex items-center gap-3">
        <h2 id={`history-title-${item.id}`} className="m-0 flex-1 text-base font-semibold">{T.title}</h2>
        {Array.isArray(list) && list.length > 0 ? (
          <Button variant="ghost" size="sm" data-testid="versions-clear" onClick={() => setConfirmClear(true)}>{T.clear}</Button>
        ) : null}
      </div>
      {note ? <div role="status" className="rp-muted text-xs" data-testid="history-note">{note}</div> : null}
      {list === undefined ? <span className="rp-muted text-sm">…</span> : null}
      {list === "failed" ? <Notice tone="bad" data-testid="history-failed">{T.failed}</Notice> : null}
      {Array.isArray(list) && list.length === 0 ? <EmptyState title={T.empty}>{T.emptyBody}</EmptyState> : null}
      {Array.isArray(list) ? list.map((version) => (
        <VersionRow key={version.revision} itemId={item.id} version={version} onRestore={() => restore(version)} />
      )) : null}
      {confirmClear ? <ConfirmDialog danger title={T.clearTitle} description={T.clearBody} confirmLabel={T.clear} cancelLabel={DETAIL.cancel} onConfirm={clear} onCancel={() => setConfirmClear(false)} /> : null}
    </section>
  );
}

function VersionRow({ itemId, version, onRestore }: { itemId: string; version: VersionInfo; onRestore: () => void }) {
  const when = new Date(version.replaced_at * 1000).toLocaleString();
  const secrets = shownSecrets(version.secret_fields, version.hidden_fields);
  const fields = Object.entries(version.fields);
  return (
    <div className="rp-line flex flex-col gap-2 border-t py-3 first:border-t-0" data-testid={`history-row-${version.revision}`}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{version.title}</div>
          <div className="rp-muted text-xs">{T.replaced(when)}{version.username ? ` · ${version.username}` : ""}</div>
        </div>
        <Button variant="ghost" size="sm" data-testid={`version-restore-${version.revision}`} onClick={onRestore}>{T.restore}</Button>
      </div>
      {fields.length > 0 ? (
        <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-sm">
          {fields.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="rp-muted">{name.replace(/_/g, " ")}</dt>
              <dd className="m-0 break-all">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {secrets.map((field) => (
        <VersionSecret key={field} itemId={itemId} revision={version.revision} field={field} />
      ))}
    </div>
  );
}

/** One secret field of one earlier version. Masked until Reveal; Copy hands the value to the clipboard without rendering it. */
function VersionSecret({ itemId, revision, field }: { itemId: string; revision: string; field: string }) {
  const guard = useVaultGuard();
  const { value, secondsLeft, show, hide } = useTimedSecret();
  const [note, setNote] = useState("");
  const revealed = value !== undefined;
  const label = field.replace(/_/g, " ");

  const toggle = () => {
    setNote("");
    if (revealed) { hide(); return; }
    void guard(() => show(() => versionReveal(itemId, revision, field)), setNote);
  };
  const copy = () => {
    setNote("");
    void guard(async () => {
      await copySecret(await versionReveal(itemId, revision, field));
      setNote(DETAIL.copySecretNote);
    }, setNote);
  };

  return (
    <div className="flex items-center gap-3" data-testid={`version-secret-${revision}-${field}`}>
      <div className="min-w-0 flex-1">
        <div className="rp-muted text-xs">{label}</div>
        <div className="rp-mono break-all" data-state={revealed ? "revealed" : "hidden"}>{revealed ? value : DETAIL.hidden}</div>
        {revealed ? <div className="rp-faint text-xs">{DETAIL.revealIn} {secondsLeft}{DETAIL.seconds}</div> : null}
        {note ? <div className="rp-muted text-xs" role="status">{note}</div> : null}
      </div>
      <Button variant="ghost" size="sm" data-testid={`version-reveal-${revision}-${field}`} aria-label={`${revealed ? DETAIL.hide : DETAIL.reveal}: ${label}`} aria-pressed={revealed} onClick={toggle}>{revealed ? DETAIL.hide : DETAIL.reveal}</Button>
      <Button variant="ghost" size="sm" data-testid={`version-copy-${revision}-${field}`} aria-label={`${DETAIL.copy}: ${label}`} onClick={copy}>{DETAIL.copy}</Button>
    </div>
  );
}
