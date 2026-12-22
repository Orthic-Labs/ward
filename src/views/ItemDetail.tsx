import { useEffect, useState } from "react";
import { Button, DescriptionList } from "@rightkit/react-shell/react";
import { DETAIL } from "../copy/detail";
import { agents, type AgentPrincipal } from "../lib/agents";
import { copySecret, copyText } from "../lib/clipboard";
import { hotpNext, runAction, shownSecrets, type HotpCode } from "../lib/records";
import { useVaultGuard } from "../lib/session";
import type { Collection, ItemSummary } from "../lib/vault";
import Attachments from "./Attachments";
import ItemHistory from "./ItemHistory";
import RecoveryCodes from "./RecoveryCodes";
import SecretRow from "./SecretRow";
import TotpRow from "./TotpRow";

const T = DETAIL;

/**
 * The detail pane of one item. Everything above the secrets comes from the item summary (no secrets). A secret is
 * fetched from the engine only through SecretRow, on an explicit Reveal or Copy. Hidden secrets (files, recovery codes,
 * one-time code seeds) are never listed as plain rows; each has its own block.
 */
export default function ItemDetail({ item, collections, onEdit, onChanged }: { item: ItemSummary; collections: readonly Collection[]; onEdit: () => void; onChanged: () => void }) {
  const nameOf = (id: string) => collections.find((c) => c.id === id)?.name ?? id;
  const plainSecrets = shownSecrets(item.secret_fields, item.hidden_fields);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-6" data-testid="item-detail">
      <header className="flex items-start gap-4">
        <span className="rp-glyph" aria-hidden="true">{item.title.slice(0, 1)}</span>
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-xl font-semibold" data-testid="item-title-text">{item.title}</h1>
          <p className="rp-muted m-0 text-sm">{nameOf(item.collection)} · {T.updated} {new Date(item.updated_at * 1000).toLocaleDateString()}</p>
        </div>
        <Button variant="secondary" size="sm" data-testid="item-edit" onClick={onEdit}>{T.edit}</Button>
      </header>

      <div className="rp-panel divide-y" style={{ borderColor: "var(--rk-line)" }}>
        {item.username ? <UsernameRow value={item.username} /> : null}
        {item.codes.totp ? <TotpRow key={`totp:${item.id}:${item.revision}`} id={item.id} /> : null}
        {item.codes.hotp ? <HotpRow key={`hotp:${item.id}`} item={item} onChanged={onChanged} /> : null}
        {plainSecrets.map((field) => (
          <SecretRow key={`${item.id}:${item.revision}:${field}`} id={item.id} field={field} />
        ))}
      </div>

      <DescriptionList
        items={[
          { label: T.fillsOn, value: item.origins.length ? <span>{item.origins.map((o) => <span key={o} className="rp-mono">{o} </span>)}<span className="rp-tag" data-tone="idle">{T.exactOnly}</span></span> : <span className="rp-muted">{T.noOrigin}</span> },
          { label: T.agentUse, value: <AgentUse itemId={item.id} /> },
          { label: T.vault, value: nameOf(item.collection) },
          ...Object.entries(item.fields).map(([name, value]) => ({ label: name, value })),
        ]}
      />

      {item.codes.recovery ? <RecoveryCodes key={`recovery:${item.id}`} item={item} onChanged={onChanged} /> : null}
      <Attachments key={`files:${item.id}`} item={item} onChanged={onChanged} />
      <ItemHistory key={`history:${item.id}`} item={item} onChanged={onChanged} />
    </div>
  );
}

/** The paired agents that may use this item. Until the engine has answered, or if it fails, nothing is claimed. */
function AgentUse({ itemId }: { itemId: string }) {
  const [principals, setPrincipals] = useState<AgentPrincipal[] | "failed" | undefined>();
  useEffect(() => {
    let live = true;
    setPrincipals(undefined);
    agents.principals().then((list) => { if (live) setPrincipals(list); }, () => { if (live) setPrincipals("failed"); });
    return () => { live = false; };
  }, [itemId]);
  if (principals === undefined) return <span className="rp-muted">…</span>;
  if (principals === "failed") return <span className="rp-muted" data-testid="agent-use">{T.agentUnknown}</span>;
  const names = principals.filter((p) => p.status === "active" && p.item_ids.includes(itemId)).map((p) => p.display_name);
  return <span className={names.length ? undefined : "rp-muted"} data-testid="agent-use">{names.length ? names.join(", ") : T.noAgent}</span>;
}

/** A user name is not a secret: it is shown, and copying it needs no timed clear. */
function UsernameRow({ value }: { value: string }) {
  const [note, setNote] = useState("");
  return (
    <div className="rp-line flex items-center gap-3 px-4 py-3" data-testid="username-row">
      <div className="min-w-0 flex-1">
        <div className="rp-muted text-xs">{T.username}</div>
        <div className="truncate" data-testid="item-username-text">{value}</div>
        {note ? <div className="rp-muted text-xs" role="status">{note}</div> : null}
      </div>
      <Button variant="ghost" size="sm" data-testid="copy-username" onClick={() => void copyText(value).then(() => setNote(T.copied), (e) => setNote(e instanceof Error ? e.message : String(e)))}>{T.copy}</Button>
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
  const [made, setMade] = useState<HotpCode | undefined>();
  const [note, setNote] = useState("");
  const shown = made && item.revision <= made.revision ? made : undefined;

  const next = () => runAction(guard, async () => {
    const code = await hotpNext(item.id, item.revision);
    setMade(code);
    onChanged();
    return undefined;
  }, setNote);

  const copy = (code: string) => runAction(guard, async () => {
    await copySecret(code);
    return T.copySecretNote;
  }, setNote);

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
      <Button variant="secondary" size="sm" data-testid="hotp-next" onClick={() => void next()}>{T.hotp.next}</Button>
      <Button variant="ghost" size="sm" data-testid="copy-hotp" disabled={!shown} onClick={() => { if (shown) void copy(shown.code); }}>{T.copy}</Button>
    </div>
  );
}
