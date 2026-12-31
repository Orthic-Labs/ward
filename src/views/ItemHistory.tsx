import { formatUnixDateTime } from "@rightkit/platform-ui";
import { Button, ConfirmDialog, EmptyState, Notice } from "@rightkit/react-shell/react";
import { DETAIL } from "../copy/detail";
import { ADDRESS_LABELS, FIELD_LABELS } from "../copy/form";
import { addressName, addressPart } from "../lib/addresses";
import { clipboard } from "../lib/clipboard";
import { useVaultGuard, fieldLabel, shownSecrets, type VersionInfo, useConfirm, useItemVersions, useSecretField, type ItemSummary } from "@rightkit/vault-ui";
import { records, REFUSAL_WORDS } from "../lib/clients";

const T = DETAIL.history;

export function fieldWords(name: string): string {
  const address = addressPart(name);
  return address ? `${addressName(address.id)}: ${ADDRESS_LABELS[address.part]}` : fieldLabel(name, FIELD_LABELS);
}

/**
 * Earlier versions of one item, newest first, as the engine lists them. Restoring makes an old version current, and
 * the engine keeps the version it replaces. A secret of an old version is fetched only on Reveal and is dropped after 20 s.
 */
export default function ItemHistory({ item, onChanged }: { item: ItemSummary; onChanged: () => void }) {
  const guard = useVaultGuard();
  const { list, note, confirmClear, restore, askClear, cancelClear, clear } = useItemVersions({
    versions: records.versions,
    guard,
    id: item.id,
    revision: item.revision,
    onChanged,
    words: { restored: T.restored, cleared: T.cleared, refusals: REFUSAL_WORDS },
  });

  const [{ pending: goingBack }, back] = useConfirm<VersionInfo>((version) => void restore(version));

  return (
    <section className="rp-panel flex flex-col gap-2 p-4" aria-labelledby={`history-title-${item.id}`} data-testid="item-history">
      <div className="flex items-center gap-3">
        <h2 id={`history-title-${item.id}`} className="m-0 flex-1 text-base font-semibold">{T.title}</h2>
        {Array.isArray(list) && list.length > 0 ? (
          <Button variant="ghost" size="sm" data-testid="versions-clear" onClick={askClear}>{T.clear}</Button>
        ) : null}
      </div>
      {note ? <div role="status" className="rp-muted text-xs" data-testid="history-note">{note}</div> : null}
      {list === undefined ? <span className="rp-muted text-sm">…</span> : null}
      {list === "failed" ? <Notice tone="bad" data-testid="history-failed">{T.failed}</Notice> : null}
      {Array.isArray(list) && list.length === 0 ? <EmptyState title={T.empty}>{T.emptyBody}</EmptyState> : null}
      {Array.isArray(list) ? list.map((version) => (
        <VersionRow key={version.revision} itemId={item.id} version={version} onRestore={() => back.ask(version)} />
      )) : null}
      {goingBack ? <ConfirmDialog title={T.restoreTitle(formatUnixDateTime(goingBack.replaced_at))} description={T.restoreBody} confirmLabel={T.restore} cancelLabel={DETAIL.cancel} onConfirm={back.confirm} onCancel={back.cancel} /> : null}
      {confirmClear ? <ConfirmDialog danger title={T.clearTitle} description={T.clearBody} confirmLabel={T.clear} cancelLabel={DETAIL.cancel} onConfirm={clear} onCancel={cancelClear} /> : null}
    </section>
  );
}

function VersionRow({ itemId, version, onRestore }: { itemId: string; version: VersionInfo; onRestore: () => void }) {
  const when = formatUnixDateTime(version.replaced_at);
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
              <dt className="rp-muted">{fieldWords(name)}</dt>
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
  const { value, secondsLeft, revealed, toggle, copy, copied, problem } = useSecretField(() => records.versions.reveal(itemId, revision, field), clipboard, guard);
  const note = problem || (copied ? DETAIL.copySecretNote : "");
  const label = fieldLabel(field, FIELD_LABELS);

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
