import { useState } from "react";
import { formatUnixDate } from "@rightkit/platform-ui";
import { Button, ConfirmDialog, DescriptionList, Notice } from "@rightkit/react-shell/react";
import { DETAIL } from "../copy/detail";
import { FIELD_LABELS, FORM } from "../copy/form";
import { ADDRESS_PARTS, addressField, addressIds, addressName, addressPart } from "../lib/addresses";
import { useVaultGuard, collectionName, fieldLabel, revealKeys, shownSecrets, useConfirm, useCopyAction, useHotp, useItemAgents, type Collection, type ItemSummary } from "@rightkit/vault-ui";
import { agents, records, REFUSAL_WORDS, trashItem } from "../lib/clients";
import { canOpen, openSite } from "../lib/shell";
import { copySecret, copyText } from "../lib/clipboard";
import Attachments from "./Attachments";
import ItemHistory from "./ItemHistory";
import RecoveryCodes from "./RecoveryCodes";
import SecretRow from "./SecretRow";
import TotpRow from "./TotpRow";

const T = DETAIL;
const NONE: ReadonlySet<string> = new Set();
/** What a website reads of a passkey; a person never needs it. */
const PASSKEY_TECHNICAL: ReadonlySet<string> = new Set(["credential_id", "user_handle", "key_algorithm", "key_curve", "key_type", "cose_algorithm", "sign_count", "discoverable"]);

/**
 * The detail pane of one item. Everything above the secrets comes from the item summary (no secrets). A secret is
 * fetched from the engine only through SecretRow, on an explicit Reveal or Copy. Hidden secrets (files, recovery codes,
 * one-time code seeds) are never listed as plain rows; each has its own block.
 */
export default function ItemDetail({ item, collections, onEdit, onChanged, onTrashed }: { item: ItemSummary; collections: readonly Collection[]; onEdit: () => void; onChanged: () => void; onTrashed: () => void }) {
  const nameOf = (id: string) => collectionName(collections, id);
  const plainSecrets = shownSecrets(item.secret_fields, item.hidden_fields);
  const technical = item.kind === "passkey" ? PASSKEY_TECHNICAL : NONE;
  const keys = revealKeys(item);
  const guard = useVaultGuard();
  const [problem, setProblem] = useState("");
  // A sync brings a file without changing the item, so the list of files is read again.
  const [synced, setSynced] = useState(0);
  const [{ pending: askingTrash }, toTrash] = useConfirm(() => {
    setProblem("");
    void guard(() => trashItem(item.id), setProblem).then((done) => { if (done) onTrashed(); });
  });

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-6" data-testid="item-detail">
      <header className="flex items-start gap-4">
        <span className="rp-glyph" aria-hidden="true">{item.title.slice(0, 1)}</span>
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-xl font-semibold" data-testid="item-title-text">{item.title}</h1>
          <p className="rp-muted m-0 text-sm">{nameOf(item.collection)} · {T.updated} {formatUnixDate(item.updated_at)}</p>
        </div>
        <Button variant="secondary" size="sm" data-testid="item-edit" onClick={onEdit}>{T.edit}</Button>
        <Button variant="ghost" size="sm" data-testid="detail-trash" onClick={() => toTrash.ask(true)}>{FORM.moveToTrash}</Button>
      </header>
      {problem ? <Notice tone="bad" data-testid="detail-problem">{problem}</Notice> : null}

      <div className="rp-panel divide-y" style={{ borderColor: "var(--rk-line)" }}>
        {item.username ? <UsernameRow value={item.username} /> : null}
        {item.codes.totp ? <TotpRow key={keys.totp} id={item.id} /> : null}
        {item.codes.hotp ? <HotpRow key={keys.hotp} item={item} onChanged={onChanged} /> : null}
        {plainSecrets.map((field) => (
          <SecretRow key={keys.secret(field)} id={item.id} field={field} />
        ))}
      </div>

      <DescriptionList
        items={[
          { label: T.fillsOn, value: item.origins.length ? (
            <span className="flex flex-col items-start gap-1">
              {item.origins.map((o) => (
                <span key={o} className="flex max-w-full flex-wrap items-center gap-2">
                  <span className="rp-mono break-all">{o}</span>
                  {canOpen(o) ? <Button variant="ghost" size="sm" data-testid="open-site" aria-label={`${T.openSite}: ${o}`} onClick={() => { setProblem(""); void openSite(o).catch(() => setProblem(T.openSiteFailed)); }}>{T.openSite}</Button> : null}
                </span>
              ))}
              <span className="rp-tag" data-tone="idle">{T.exactOnly}</span>
            </span>
          ) : <span className="rp-muted">{T.noOrigin}</span> },
          { label: T.agentUse, value: <AgentUse itemId={item.id} /> },
          { label: T.vault, value: nameOf(item.collection) },
          ...(item.meta.tags?.length ? [{ label: T.tags, value: item.meta.tags.join(", ") }] : []),
          ...(item.meta.folder ? [{ label: FORM.folder, value: item.meta.folder }] : []),
          ...Object.entries(item.fields).filter(([name]) => !technical.has(name) && !addressPart(name)).map(([name, value]) => ({ label: fieldLabel(name, FIELD_LABELS), value })),
          ...addressIds(Object.keys(item.fields)).map((id) => ({ label: addressName(id), value: ADDRESS_PARTS.map((part) => item.fields[addressField(id, part)]).filter(Boolean).join(", ") })),
        ]}
      />
      {item.kind === "passkey" ? (
        <details data-testid="passkey-technical">
          <summary className="rp-muted cursor-pointer text-sm">{T.technical}</summary>
          <div className="pt-3"><DescriptionList dense items={Object.entries(item.fields).filter(([name]) => technical.has(name)).map(([name, value]) => ({ label: fieldLabel(name, FIELD_LABELS), value: <span className="rp-mono break-all">{value}</span> }))} /></div>
        </details>
      ) : null}

      {item.codes.recovery ? <RecoveryCodes key={`recovery:${item.id}`} item={item} onChanged={onChanged} /> : null}
      <Attachments key={`files:${item.id}:${synced}`} item={item} onChanged={onChanged} onSynced={() => setSynced((n) => n + 1)} />
      <ItemHistory key={`history:${item.id}`} item={item} onChanged={onChanged} />
      {askingTrash ? <ConfirmDialog title={FORM.trashTitle} description={FORM.trashBody} confirmLabel={FORM.moveToTrash} cancelLabel={FORM.cancel} onConfirm={toTrash.confirm} onCancel={toTrash.cancel} /> : null}
    </div>
  );
}

/** The paired agents that may use this item. Until the engine has answered, or if it fails, nothing is claimed. */
function AgentUse({ itemId }: { itemId: string }) {
  const found = useItemAgents(agents.principals, itemId);
  if (found.state === "loading") return <span className="rp-muted">…</span>;
  if (found.state === "failed") return <span className="rp-muted" data-testid="agent-use">{T.agentUnknown}</span>;
  const { names } = found;
  return <span className={names.length ? undefined : "rp-muted"} data-testid="agent-use">{names.length ? names.join(", ") : T.noAgent}</span>;
}

/** A user name is not a secret: it is shown, and copying it needs no timed clear. */
function UsernameRow({ value }: { value: string }) {
  const guard = useVaultGuard();
  const { copied, problem, run } = useCopyAction(guard);
  const note = problem || (copied ? T.copied : "");
  return (
    <div className="rp-line flex items-center gap-3 px-4 py-3" data-testid="username-row">
      <div className="min-w-0 flex-1">
        <div className="rp-muted text-xs">{T.username}</div>
        <div className="truncate" data-testid="item-username-text">{value}</div>
        {note ? <div className="rp-muted text-xs" role="status">{note}</div> : null}
      </div>
      <Button variant="ghost" size="sm" data-testid="copy-username" onClick={() => void run(() => copyText(value))}>{T.copy}</Button>
    </div>
  );
}

/**
 * The next HOTP code (RFC 4226). Each press uses one code and the engine saves the counter, so the item's revision
 * changes and the parent is told. A made code stays on screen only while the item has not moved past the revision
 * that saved its counter: any later edit clears it. Copy hands it to the clipboard.
 */
function HotpRow({ item, onChanged }: { item: ItemSummary; onChanged: () => void }) {
  const guard = useVaultGuard();
  const { shown, note, next, copy } = useHotp(
    { records, guard, copySecret, onChanged, words: { copied: T.copySecretNote, refusals: REFUSAL_WORDS } },
    item,
  );

  return (
    <div className="rp-line flex items-center gap-3 px-4 py-3" data-testid="hotp-row">
      <div className="min-w-0 flex-1">
        <div className="rp-muted text-xs">{T.hotp.title}</div>
        <div className="flex items-center gap-2">
          <span className="rp-mono text-base font-medium" data-testid="hotp-code">{shown ? shown.code : "··· ···"}</span>
          {shown ? <span className="rp-tag" data-tone="idle" data-testid="hotp-counter">{T.hotp.counter(shown.counter)}</span> : null}
        </div>
        {shown ? null : <div className="rp-muted text-xs">{T.hotp.none}</div>}
        <div className="rp-muted text-xs">{T.hotp.note}</div>
        {note ? <div className="rp-muted text-xs" role="status" data-testid="hotp-note">{note}</div> : null}
      </div>
      <Button variant="secondary" size="sm" data-testid="hotp-next" onClick={next}>{T.hotp.next}</Button>
      <Button variant="ghost" size="sm" data-testid="copy-hotp" disabled={!shown} onClick={copy}>{T.copy}</Button>
    </div>
  );
}
