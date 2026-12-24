import { useEffect, useState } from "react";
import { Button, DescriptionList, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { OWNER_COPY as T } from "../copy/agents";
import { isKnownOwnerAction, ownerDisclosure, secondsLeft, useOwnerQueue, type OwnerAction, type OwnerRequest } from "@rightkit/vault-ui";
import { owner } from "../lib/clients";

/** A map, so an action such as "constructor" is never read from the prototype chain. */
const TITLES = new Map<OwnerAction, string>([
  ["read", T.readTitle],
  ["run", T.runTitle],
  ["inject", T.injectTitle],
  ["fill", T.fillTitle],
]);

/** Waiting requests the owner answers. Shows nothing when none wait. Deny has the focus: nothing is given unless the owner allows it. */
export default function OwnerRequests() {
  const [{ requests, now, busy, problem }, queue] = useOwnerQueue({ owner });
  const [announce, setAnnounce] = useState("");
  const notice = problem === "gone" ? T.gone : problem === "failed" ? T.failed : "";

  useEffect(() => {
    if (requests.length > 0) setAnnounce(`${T.title}: ${requests.length}`);
    else setAnnounce("");
  }, [requests.length]);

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
          onAnswer={(approve) => void queue.answer(req, approve)}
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
  const actionTitle = isKnownOwnerAction(req.action) ? TITLES.get(req.action) : undefined;
  const known = actionTitle !== undefined;
  const title = actionTitle ?? T.unknownTitle;
  const left = secondsLeft(req.expires_in, now, Date.now());
  const { run, page } = ownerDisclosure(req);
  const items = [
    ...(run ? [
      { label: T.program, value: <span className="rp-mono">{run.program}</span> },
      { label: T.args, value: run.args.length ? (
        <span className="flex flex-wrap gap-2">{run.args.map((arg, i) => <span key={i} className="rp-mono">{arg}</span>)}</span>
      ) : <span className="rp-muted">{T.noArgs}</span> },
    ] : []),
    ...(page !== undefined ? [
      { label: T.page, value: <span className="rp-mono">{page}</span> },
    ] : []),
  ];

  return (
    <article className="rp-panel flex flex-col gap-4 p-5" data-testid="owner-request" data-action={req.action} data-request={req.request} aria-label={title}>
      <h3 className="m-0 text-base font-medium">{title}</h3>
      {items.length > 0 ? <DescriptionList dense items={items} /> : null}
      {run ? <Notice tone="warn" data-testid="owner-claim">{T.claimNote}</Notice> : null}
      {page !== undefined ? <p className="rp-muted m-0 text-sm">{T.pageNote}</p> : null}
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
