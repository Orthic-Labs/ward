import { useEffect, useState } from "react";
import { describedGuard, itemReader, secretReader, totpReader, type ItemSummary } from "@rightkit/vault-web";
import { shownSecrets, useLatestValue, useSecretReveal, useTotpReveal } from "@rightkit/vault-ui";
import { copySecret, copyText } from "./clipboard";
import { COPY } from "./copy";
import { messageOf, useSession } from "./session";

const V = COPY.vault;

/** Seed fields make one-time codes and `attachment.*` fields hold attachment keys. Neither is offered to reveal or copy. */
const SEED_FIELDS = ["totp_seed", "totp", "hotp_seed", "passkey_record"];

/** One secret field: masked by default, shown for 20 seconds on request, copied with a 30 second verified clear. */
function SecretRow({ itemId, field }: { itemId: string; field: string }) {
  const { call } = useSession();
  const secret = useSecretReveal(`${itemId}:${field}`, {
    load: secretReader(call, itemId, field),
    copySecret,
    describe: messageOf,
    copyFailed: COPY.web.copyFailed,
  });

  return (
    <div className="rp-detail" data-testid={`secret-${field}`}>
      <div className="rp-muted rp-small">{field === "password" ? V.password : field}</div>
      <div className="rp-row-plain">
        <div className="rp-mono rp-break rp-grow" data-state={secret.value !== undefined ? "revealed" : "hidden"}>{secret.value ?? V.hidden}</div>
        <button className="rp-btn" data-variant="ghost" onClick={secret.value !== undefined ? secret.hide : secret.reveal}>{secret.value !== undefined ? V.hide : V.reveal}</button>
        <button className="rp-btn" data-variant="ghost" onClick={secret.copy}>{V.copy}</button>
      </div>
      {secret.value !== undefined ? <div className="rp-faint rp-small">{V.revealIn} {secret.secondsLeft}{V.seconds}</div> : null}
      {secret.copied ? <div className="rp-muted rp-small" role="status">{V.copySecretNote}</div> : null}
      {secret.error ? <div className="rp-notice" data-tone="bad" role="alert">{secret.error}</div> : null}
    </div>
  );
}

/** The one-time code of an item, fetched on request and shown with its remaining validity. Never stored. */
function CodeRow({ itemId }: { itemId: string }) {
  const { call } = useSession();
  const [guard] = useState(() => describedGuard(messageOf));
  const code = useTotpReveal(itemId, totpReader(call, itemId), guard);
  return (
    <div className="rp-detail">
      <div className="rp-muted rp-small">{V.totp}</div>
      <div className="rp-row-plain">
        <div className="rp-mono rp-grow">{code.code ?? V.hidden}</div>
        <button className="rp-btn" data-variant="ghost" onClick={code.shown ? code.hide : code.show}>{code.shown ? V.hide : V.reveal}</button>
      </div>
      {code.failed ? <div className="rp-notice" data-tone="bad" role="alert">{code.error}</div> : null}
    </div>
  );
}

/** The detail of one item. All text is rendered as text; origins are shown, never made into links. */
export default function ItemView({ id, revisionKey, onEdit, onDelete }: { id: string; revisionKey: number; onEdit: (item: ItemSummary) => void; onDelete: (item: ItemSummary) => void }) {
  const { call } = useSession();
  const { value: item, error } = useLatestValue(`${id}:${revisionKey}`, itemReader(call, id), messageOf);
  const [note, setNote] = useState("");

  useEffect(() => setNote(""), [id, revisionKey]);

  if (error) return <div className="rp-notice" data-tone="bad" role="alert">{error}</div>;
  if (!item) return null;
  const secrets = shownSecrets(item.secretFields, SEED_FIELDS).filter((f) => !f.startsWith("attachment."));
  return (
    <article className="rp-stack" data-testid="item-view" aria-label={item.title}>
      <header className="rp-row-plain">
        <h2 className="rp-grow">{item.title}</h2>
        <button className="rp-btn" onClick={() => onEdit(item)}>{V.edit}</button>
        <button className="rp-btn" data-variant="danger" onClick={() => onDelete(item)}>{V.remove}</button>
      </header>
      {item.username ? (
        <div className="rp-detail">
          <div className="rp-muted rp-small">{V.username}</div>
          <div className="rp-row-plain">
            <div className="rp-grow rp-break">{item.username}</div>
            <button className="rp-btn" data-variant="ghost" onClick={() => void copyText(item.username ?? "").then(() => setNote(COPY.quick.copiedPlain), () => setNote(COPY.web.copyFailed))}>{V.copy}</button>
          </div>
        </div>
      ) : null}
      {secrets.map((f) => <SecretRow key={`${item.id}:${f}`} itemId={item.id} field={f} />)}
      {item.secretFields.includes("totp_seed") || item.secretFields.includes("totp") ? <CodeRow itemId={item.id} /> : null}
      <div className="rp-detail">
        <div className="rp-muted rp-small">{V.fillsOn}</div>
        {item.origins.length === 0 ? <div className="rp-faint">{V.noOrigin}</div> : item.origins.map((o) => <div key={o} className="rp-mono rp-break">{o}</div>)}
      </div>
      {Object.keys(item.fields).length > 0 ? (
        <div className="rp-detail">
          <div className="rp-muted rp-small">{V.otherFields}</div>
          {Object.entries(item.fields).map(([k, v]) => <div key={k}><span className="rp-muted">{k}: </span><span className="rp-break">{v}</span></div>)}
        </div>
      ) : null}
      <div className="rp-faint rp-small">{V.updated} {new Date(item.updatedAt * 1000).toLocaleString()}</div>
      {note ? <div className="rp-muted rp-small" role="status">{note}</div> : null}
    </article>
  );
}
