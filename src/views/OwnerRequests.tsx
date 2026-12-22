import { useCallback, useEffect, useState } from "react";
import { Button, DescriptionList, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { OWNER_COPY as T } from "../copy/agents";
import { EngineError, type OwnerRequest } from "@rightkit/vault-ui";
import { owner } from "../lib/clients";

/** How often the waiting requests are read while the window is visible. Requests lapse after about two minutes. */
export const OWNER_POLL_MS = 2_000;

/** A map, so an action such as "constructor" is never read from the prototype chain. */
const TITLES = new Map<string, string>([
  ["read", T.readTitle],
  ["run", T.runTitle],
  ["inject", T.injectTitle],
  ["fill", T.fillTitle],
]);

/** Waiting requests the owner answers. Shows nothing when none wait. Deny has the focus: nothing is given unless the owner allows it. */
export default function OwnerRequests() {
  const [requests, setRequests] = useState<readonly OwnerRequest[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<string | undefined>();
  const [notice, setNotice] = useState("");
  const [announce, setAnnounce] = useState("");

  // The engine answers "locked" when the vault is closed; nothing can be waiting then, so a failed read shows nothing.
  // A notice belongs to the requests on screen: once none wait, it goes too, so nothing is left behind.
  const load = useCallback(async () => {
    try {
      const next = await owner.pending();
      setRequests(next);
      if (next.length === 0) setNotice("");
      setNow(Date.now());
    } catch {
      setRequests([]);
      setNotice("");
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, OWNER_POLL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [load]);

  useEffect(() => {
    if (requests.length > 0) setAnnounce(`${T.title}: ${requests.length}`);
    else setAnnounce("");
  }, [requests.length]);

  const answer = async (req: OwnerRequest, approve: boolean) => {
    setBusy(req.request);
    setNotice("");
    try {
      await owner.decide(req.request, approve);
    } catch (e) {
      setNotice(e instanceof EngineError && e.code === "not_found" ? T.gone : T.failed);
    } finally {
      setBusy(undefined);
    }
    await load();
  };

  if (requests.length === 0) return null;

  return (
    <section aria-label={T.title} data-testid="owner-requests" className="flex flex-col gap-4">
      <SectionTitle>{T.title}</SectionTitle>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="owner-live">{announce}</div>
      <Notice tone="info">{T.note}</Notice>
      {notice ? <Notice tone="bad" data-testid="owner-notice">{notice}</Notice> : null}
      {requests.map((req, index) => (
        <OwnerCard
          key={req.request}
          req={req}
          now={now}
          first={index === 0}
          busy={busy === req.request}
          onAnswer={(approve) => void answer(req, approve)}
        />
      ))}
    </section>
  );
}

function OwnerCard({ req, now, first, busy, onAnswer }: {
  req: OwnerRequest;
  now: number;
  first: boolean;
  busy: boolean;
  onAnswer: (approve: boolean) => void;
}) {
  const actionTitle = TITLES.get(req.action);
  const known = actionTitle !== undefined;
  const title = actionTitle ?? T.unknownTitle;
  const left = Math.max(0, Math.round(req.expires_in - (Date.now() - now) / 1000));
  const items = [
    ...(req.action === "run" ? [
      { label: T.program, value: <span className="rp-mono">{req.program ?? ""}</span> },
      { label: T.args, value: req.args.length ? (
        <span className="flex flex-wrap gap-2">{req.args.map((arg, i) => <span key={i} className="rp-mono">{arg}</span>)}</span>
      ) : <span className="rp-muted">{T.noArgs}</span> },
    ] : []),
    ...(req.action === "fill" ? [
      { label: T.page, value: <span className="rp-mono">{req.origin ?? ""}</span> },
    ] : []),
  ];

  return (
    <article className="rp-panel flex flex-col gap-4 p-5" data-testid="owner-request" data-action={req.action} data-request={req.request} aria-label={title}>
      <h3 className="m-0 text-base font-medium">{title}</h3>
      {items.length > 0 ? <DescriptionList dense items={items} /> : null}
      {req.action === "run" ? <Notice tone="warn" data-testid="owner-claim">{T.claimNote}</Notice> : null}
      {req.action === "fill" ? <p className="rp-muted m-0 text-sm">{T.pageNote}</p> : null}
      {known ? (
        <div className="flex flex-col gap-2" data-testid="owner-fields">
          <div className="rp-muted text-sm">{T.fields}</div>
          <ul className="m-0 flex flex-col gap-1 p-0" style={{ listStyle: "none" }}>
            {req.wanted.map((w, i) => (
              <li key={`${w.item}-${w.field}-${i}`} className="rp-line flex flex-wrap items-baseline gap-2 border-b py-2 last:border-b-0" data-testid="owner-field">
                <span className="font-medium">{w.title}</span>
                {w.username ? <span className="rp-muted text-sm">{T.username}: {w.username}</span> : null}
                <span className="rp-muted text-sm">{T.collection}: {w.collection}</span>
                <span className="rp-mono text-sm">{T.field}: {w.field}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Notice tone="bad" data-testid="owner-unknown">{T.unknownBody}</Notice>
      )}
      <div className="rp-muted text-sm">{T.expiresIn(left)}</div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" data-testid="owner-allow" disabled={busy || !known} aria-label={`${T.allow}: ${title}`} onClick={() => onAnswer(true)}>{T.allow}</Button>
        {/* Deny is the default: it takes the focus on the first request. */}
        <Button variant="primary" data-testid="owner-deny" autoFocus={first} disabled={busy} aria-label={`${T.deny}: ${title}`} onClick={() => onAnswer(false)}>{T.deny}</Button>
      </div>
    </article>
  );
}
