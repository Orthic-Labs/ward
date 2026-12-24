import { useState, useSyncExternalStore, type FormEvent } from "react";
import { ITEM_KINDS, LIMITS, createItemEditor, type ItemKind, type ItemSummary } from "@rightkit/vault-web";
import { COPY } from "./copy";
import Generator from "./Generator";
import { messageOf, useSession } from "./session";

const V = COPY.vault;
const KIND_LABEL: Record<ItemKind, string> = {
  login: COPY.nav.login, passkey: COPY.nav.passkey, api_credential: COPY.nav.api_credential, ssh_key: COPY.nav.ssh_key,
  card: COPY.nav.card, note: COPY.nav.note, identity: COPY.nav.identity, password: COPY.nav.password, record: COPY.nav.record,
};

/**
 * Create or edit an item. The password field starts empty on an edit: leaving it empty keeps the stored secret. What a
 * save sends and when the typed password is dropped are the package's (`createItemEditor`).
 */
export default function ItemForm({ item, collection, onSaved, onCancel }: { item?: ItemSummary; collection: string; onSaved: (saved: ItemSummary) => void; onCancel: () => void }) {
  const { call } = useSession();
  const [editor] = useState(() => createItemEditor({ item, collection, call, describe: messageOf, refusedOrigins: V.websiteNote, onSaved }));
  const { fields, kindLocked, ready, busy, error } = useSyncExternalStore(editor.subscribe, editor.getState);
  const [generating, setGenerating] = useState(false);

  const submit = (e: FormEvent) => { e.preventDefault(); void editor.submit(); };

  return (
    <form className="rp-stack" data-testid="item-form" onSubmit={submit}>
      <h2>{item ? V.edit : V.newItem}</h2>
      <label className="rp-field">{V.title}<input data-testid="item-title" value={fields.title} onChange={(e) => editor.set("title", e.target.value)} autoFocus required maxLength={LIMITS.titleChars} /></label>
      <label className="rp-field">{V.kind}
        <select value={fields.kind} onChange={(e) => editor.set("kind", e.target.value as ItemKind)} disabled={kindLocked}>
          {ITEM_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
      </label>
      <label className="rp-field">{V.username}<input value={fields.username} onChange={(e) => editor.set("username", e.target.value)} autoComplete="off" /></label>
      <label className="rp-field">{V.originsLabel}
        <textarea rows={2} value={fields.origins} onChange={(e) => editor.set("origins", e.target.value)} spellCheck={false} />
        <span className="rp-muted rp-small">{V.originsNote}</span>
      </label>
      <label className="rp-field">{V.password}
        <input data-testid="item-password" type="password" autoComplete="new-password" value={fields.password} onChange={(e) => editor.set("password", e.target.value)} />
        {item ? <span className="rp-muted rp-small">{V.replaceNote}</span> : null}
      </label>
      <div><button type="button" className="rp-btn" onClick={() => setGenerating((g) => !g)}>{V.generate}</button></div>
      {generating ? <Generator onUse={(value) => editor.set("password", value)} onClose={() => setGenerating(false)} /> : null}
      {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
      <div className="rp-row-plain">
        <button type="submit" className="rp-btn" data-variant="primary" data-testid="item-save" disabled={busy || !ready}>{V.save}</button>
        <button type="button" className="rp-btn" data-variant="ghost" onClick={onCancel}>{V.cancel}</button>
      </div>
    </form>
  );
}
