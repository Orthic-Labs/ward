import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ConfirmDialog, DescriptionList, EmptyState, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { AGENT_COPY as T } from "../copy/agents";
import { agents, type AgentGrant, type AgentPrincipal, type AgentReceipt, type ApprovalRequest, type DecideInput } from "../lib/agents";
import { useVaultGuard } from "../lib/session";
import PairAgent from "./PairAgent";
import WorkloadsPanel from "./WorkloadsPanel";

export type AgentsSection = "approvals" | "principals" | "workloads" | "activity";

/** How often the pending list is read while this view is visible. */
export const APPROVALS_POLL_MS = 3_000;

const DURATIONS = [
  { label: T.min15, seconds: 15 * 60 },
  { label: T.hour1, seconds: 60 * 60 },
  { label: T.hours8, seconds: 8 * 60 * 60 },
] as const;
/** The engine has no unlimited grant: an omitted budget means one use, so every choice here sends its count. */
const USES = [
  { id: "1", label: T.once, uses: 1 },
  { id: "10", label: T.tenUses, uses: 10 },
] as const;

/**
 * What an "Approve once" lasts, sent explicitly with the decision. The engine keeps an exact request's approval for ten
 * minutes and ignores a duration on one-time decisions, so this is the window the owner is shown and the engine applies.
 */
const ONCE_SECONDS = 10 * 60;

const stamp = (unix: number) => new Date(unix * 1000).toLocaleString();
const spanText = (seconds: number) => (seconds % 3600 === 0 ? T.spanHours(seconds / 3600) : T.spanMinutes(Math.max(1, Math.round(seconds / 60))));
const leftText = (expiresAt: number, nowMs: number) => {
  const s = Math.round(expiresAt - nowMs / 1000);
  if (s <= 0) return T.expired;
  return T.leftIn(s >= 90 ? T.spanMinutes(Math.round(s / 60)) : T.spanSeconds(s));
};
const operationText = (operation: string) => (operation === "ssh_sign" ? T.opSsh : T.opConnector);

/**
 * Approvals, the stop switch, paired agents with their grants, workload machines and the activity list.
 * The stop switch is above every section, so it is always reachable. Nothing here shows or asks for a secret.
 */
export default function AgentsView({ section }: { section: AgentsSection }) {
  return (
    <div className="h-full overflow-y-auto p-6" data-testid={`agents-${section}`}>
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <KillSwitch />
        {section === "approvals" ? <Approvals /> : null}
        {section === "principals" ? <Principals /> : null}
        {section === "workloads" ? <WorkloadsPanel /> : null}
        {section === "activity" ? <Activity /> : null}
      </div>
    </div>
  );
}

/** The owner's global stop. Both controls stay enabled: a stop can be issued at any time, and a resume at any time. */
function KillSwitch() {
  const guard = useVaultGuard();
  const [halted, setHalted] = useState<boolean | undefined>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const next = await guard(() => agents.grants(), () => setHalted(undefined));
    if (next) setHalted(next.halted);
  }, [guard]);

  useEffect(() => { void load(); }, [load]);

  const toggle = async (stop: boolean) => {
    setBusy(true);
    setNotice("");
    const done = await guard(() => (stop ? agents.halt() : agents.resume()), () => setNotice(T.failed));
    setBusy(false);
    if (!done) return;
    setHalted(done.halted);
    if (stop) setNotice(done.stored ? T.stopped : T.stopNotSaved);
    else setNotice(done.halted ? T.resumeFailed : T.resumed);
  };

  const status = halted === undefined ? T.killUnknown : halted ? T.killHalted : T.killOn;

  return (
    <section className="rp-panel flex flex-col gap-3 p-5" aria-label={T.killTitle} data-testid="agent-kill-switch">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 font-medium">{T.killTitle}</div>
        {halted === undefined ? null : <span className="rp-tag" data-tone={halted ? "bad" : undefined} data-testid="agent-halted-state">{halted ? T.stopped : T.killOn}</span>}
      </div>
      <p className="m-0 text-sm" data-testid="agent-kill-status">{status}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" data-testid="agent-stop" disabled={busy} onClick={() => void toggle(true)}>{T.stop}</Button>
        <Button variant="secondary" data-testid="agent-resume" disabled={busy} onClick={() => void toggle(false)}>{T.resume}</Button>
      </div>
      <p className="rp-muted m-0 text-sm">{T.killNote}</p>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{notice}</div>
      {notice ? <Notice tone={halted ? "warn" : "ok"} data-testid="agent-kill-notice">{notice}</Notice> : null}
    </section>
  );
}

function Approvals() {
  const guard = useVaultGuard();
  const [requests, setRequests] = useState<readonly ApprovalRequest[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [announce, setAnnounce] = useState("");
  const [notice, setNotice] = useState("");
  const seen = useRef<Set<string> | undefined>(undefined);

  const load = useCallback(async () => {
    const next = await guard(() => agents.approvals(), setNotice);
    if (!next) return;
    setNotice("");
    setRequests(next);
    setNow(Date.now());
    setLoaded(true);
    const known = seen.current;
    seen.current = new Set(next.map((r) => r.request_id));
    const fresh = known ? next.filter((r) => !known.has(r.request_id)) : [];
    if (fresh.length) setAnnounce(`${T.newRequest}: ${fresh.map((r) => r.principal.display_name).join(", ")}`);
  }, [guard]);

  // Poll only while the window is visible; catch up at once when it becomes visible again.
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, APPROVALS_POLL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [load]);

  return (
    <>
      <SectionTitle>{T.pendingTitle}</SectionTitle>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="approvals-live">{announce}</div>
      {notice ? <Notice tone="bad" data-testid="agents-notice">{notice}</Notice> : null}
      {loaded && requests.length === 0 ? <EmptyState title={T.none}>{T.noneBody}</EmptyState> : null}
      {requests.map((req, index) => (
        <ApprovalCard key={req.request_id} req={req} now={now} first={index === 0} onDecided={() => void load()} />
      ))}
    </>
  );
}

function ApprovalCard({ req, now, first, onDecided }: { req: ApprovalRequest; now: number; first: boolean; onDecided: () => void }) {
  const guard = useVaultGuard();
  const [choosing, setChoosing] = useState(false);
  const [duration, setDuration] = useState<number | undefined>();
  const [uses, setUses] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const cardRef = useRef<HTMLElement>(null);
  const name = req.principal.display_name;
  // A one-time request (an exact query and body, or an SSH signature) takes one use; the owner picks no duration.
  const oneTime = req.once !== undefined || req.operation === "ssh_sign";
  // A truncated exact request must not be approved: the owner would approve text the window did not show in full.
  const exactIncomplete = req.once !== undefined && !req.once.complete;

  const send = async (input: Pick<DecideInput, "decision" | "duration_seconds" | "uses">) => {
    setBusy(true);
    setNotice("");
    const done = await guard(() => agents.decide({ request_id: req.request_id, plan_hash: req.plan_hash, ...input }), () => setNotice(T.failed));
    setBusy(false);
    if (done) onDecided();
  };
  const approveOnce = () => {
    if (exactIncomplete) return;
    void send({ decision: "approve", duration_seconds: ONCE_SECONDS, uses: 1 });
  };
  const approve = () => {
    const pick = USES.find((u) => u.id === uses);
    if (duration === undefined || !pick) return;
    void send({ decision: "approve", duration_seconds: duration, uses: pick.uses });
  };
  const close = () => { setChoosing(false); window.setTimeout(() => cardRef.current?.querySelector<HTMLButtonElement>("[data-testid='approval-deny']")?.focus(), 0); };

  return (
    <article ref={cardRef} className="rp-panel flex flex-col gap-4 p-5" data-testid="approval-card" data-request-id={req.request_id} aria-label={`${T.who}: ${name}`}>
      <header className="flex items-center gap-3">
        <span className="rp-glyph" aria-hidden="true">{name.slice(0, 1)}</span>
        <div className="min-w-0 flex-1">
          <div className="font-medium">{name}</div>
          <div className="rp-muted text-sm">{req.principal.harness} · {T.expires}: {leftText(req.expires_at, now)}</div>
        </div>
      </header>
      <DescriptionList
        dense
        items={[
          { label: T.operation, value: operationText(req.operation) },
          { label: T.service, value: req.service },
          { label: T.request, value: req.plan
            ? <span className="rp-mono">{req.plan.method} {req.plan.host}{req.plan.path} ({req.plan.connector}: {req.plan.action})</span>
            : <span className="rp-muted">{T.noPlan}</span> },
          { label: T.target, value: req.target ? <span className="rp-mono">{req.target}</span> : <span className="rp-muted">{T.noTarget}</span> },
          { label: T.reason, value: req.reason },
          { label: T.task, value: <span className="rp-mono">{req.task_id}</span> },
          // A one-time approval shows how long it lasts: a fixed window for an exact request, and until the request
          // expires for an SSH signature (the engine creates no grant for either).
          ...(oneTime
            ? [req.once !== undefined
                ? { label: T.duration, value: T.spanMinutes(ONCE_SECONDS / 60) }
                : { label: T.expires, value: leftText(req.expires_at, now) }]
            : [{ label: T.asked, value: req.duration_seconds ? spanText(req.duration_seconds) : <span className="rp-muted">{T.noTarget}</span> }]),
        ]}
      />
      <Notice tone="info">{T.promise}</Notice>
      <p className="rp-muted m-0 text-sm">{T.claimNote}</p>

      {req.once ? (
        <section className="flex flex-col gap-2" aria-label={T.exactTitle} data-testid="approval-exact">
          <div className="font-medium text-sm">{T.exactTitle}</div>
          <div className="rp-muted text-sm">{T.exactQuery}</div>
          <pre className="rp-mono m-0 overflow-x-auto whitespace-pre-wrap break-all text-sm" data-testid="approval-exact-query">{req.once.query || T.exactEmpty}</pre>
          <div className="rp-muted text-sm">{T.exactBody}</div>
          <pre className="rp-mono m-0 overflow-x-auto whitespace-pre-wrap break-all text-sm" data-testid="approval-exact-body">{req.once.body || T.exactEmpty}</pre>
          {req.once.complete ? null : <Notice tone="warn" data-testid="approval-exact-incomplete">{T.exactIncomplete}</Notice>}
        </section>
      ) : null}

      {notice ? <Notice tone="bad" data-testid="approval-notice">{notice}</Notice> : null}

      {choosing && !oneTime ? (
        <div className="flex flex-col gap-3" role="group" aria-label={T.approve} data-testid="approve-choice" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } }}>
          <p className="rp-muted m-0 text-sm">{T.chooseNote}</p>
          <fieldset className="m-0 flex flex-wrap items-center gap-4 border-0 p-0">
            <legend className="rp-muted mb-1 p-0 text-sm">{T.duration}</legend>
            {DURATIONS.map((d) => (
              <label key={d.seconds} className="flex items-center gap-2">
                <input type="radio" name={`dur-${req.request_id}`} data-testid={`approve-duration-${d.seconds}`} checked={duration === d.seconds} onChange={() => setDuration(d.seconds)} autoFocus={d.seconds === DURATIONS[0].seconds} />
                {d.label}
              </label>
            ))}
          </fieldset>
          <fieldset className="m-0 flex flex-wrap items-center gap-4 border-0 p-0">
            <legend className="rp-muted mb-1 p-0 text-sm">{T.uses}</legend>
            {USES.map((u) => (
              <label key={u.id} className="flex items-center gap-2">
                <input type="radio" name={`uses-${req.request_id}`} data-testid={`approve-uses-${u.id}`} checked={uses === u.id} onChange={() => setUses(u.id)} />
                {u.label}
              </label>
            ))}
          </fieldset>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" data-testid="approve-back" onClick={close}>{T.back}</Button>
            <Button variant="secondary" data-testid="approve-confirm" disabled={busy || duration === undefined || uses === undefined} onClick={approve}>{T.confirmApprove}</Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-2">
          {oneTime ? (
            <Button variant="secondary" data-testid="approval-approve-once" disabled={busy || exactIncomplete} aria-label={`${T.approveOnce} ${name}`} onClick={approveOnce}>{T.approveOnce}</Button>
          ) : (
            <Button variant="secondary" data-testid="approval-approve" disabled={busy} aria-label={`${T.approve} ${name}`} onClick={() => setChoosing(true)}>{T.approve}</Button>
          )}
          {/* Deny is the default: it takes focus on the first card, and nothing is approved without an explicit choice. */}
          <Button variant="primary" data-testid="approval-deny" autoFocus={first} disabled={busy} aria-label={`${T.deny} ${name}`} onClick={() => void send({ decision: "deny" })}>{T.deny}</Button>
        </div>
      )}
    </article>
  );
}

function Principals() {
  const guard = useVaultGuard();
  const [list, setList] = useState<readonly AgentPrincipal[]>([]);
  const [grants, setGrants] = useState<readonly AgentGrant[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [confirm, setConfirm] = useState<AgentPrincipal | undefined>();
  const [pairing, setPairing] = useState(false);
  const [paired, setPaired] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const [next, all] = await Promise.all([guard(() => agents.principals(), setNotice), guard(() => agents.grants(), setNotice)]);
    if (next) { setList(next); setLoaded(true); }
    if (all) setGrants(all.grants);
  }, [guard]);
  useEffect(() => { void load(); }, [load]);

  const revoke = (p: AgentPrincipal) => {
    setConfirm(undefined); setNotice(""); setPaired(false);
    void guard(async () => { await agents.revoke(p.id); await load(); }, () => setNotice(T.failed));
  };

  return (
    <>
      <SectionTitle>{T.principalsTitle}</SectionTitle>
      {notice ? <Notice tone="bad" data-testid="agents-notice">{notice}</Notice> : null}
      {paired ? <Notice tone="ok" data-testid="pair-done">{T.paired}</Notice> : null}
      {pairing ? (
        <PairAgent
          onPaired={() => { setPairing(false); setPaired(true); void load(); }}
          onCancel={() => setPairing(false)}
        />
      ) : (
        <div>
          <Button variant="primary" data-testid="pair-open" onClick={() => { setPaired(false); setPairing(true); }}>{T.pairButton}</Button>
        </div>
      )}
      {loaded && list.length === 0 ? <EmptyState title={T.noPrincipals}>{T.noPrincipalsBody}</EmptyState> : null}
      {list.length > 0 ? (
        <div className="rp-panel" role="list" aria-label={T.principalsTitle}>
          {list.map((p) => (
            <div key={p.id} role="listitem" data-testid="principal-row" className="rp-line flex items-center gap-3 border-b px-4 py-3 last:border-b-0">
              <span className="rp-glyph" aria-hidden="true">{p.display_name.slice(0, 1)}</span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{p.display_name}</div>
                <div className="rp-muted text-sm">{p.harness} · {T.pairedOn} {stamp(p.paired_at)}</div>
                <div className="rp-muted truncate text-sm">{T.program}: <span className="rp-mono">{p.peer.executable}</span> · {T.runsAs}: {p.peer.user ?? "-"}</div>
                <div className="rp-muted text-sm">{p.connected ? T.connected : T.notConnected} · {T.sshKeys}: {p.ssh_key_count || T.noSshKeys}</div>
                <div className="rp-muted text-sm">{T.services}: {p.services.length ? p.services.join(", ") : T.noServices}</div>
              </div>
              <span className="rp-tag" data-tone={p.status === "active" ? undefined : "idle"}>{p.status === "active" ? T.active : p.status === "revoked" ? T.revoked : p.status}</span>
              {p.status === "revoked" ? null : <Button variant="danger" size="sm" data-testid="principal-revoke" aria-label={`${T.revoke} ${p.display_name}`} onClick={() => setConfirm(p)}>{T.revoke}</Button>}
            </div>
          ))}
        </div>
      ) : null}

      <SectionTitle>{T.grantsTitle}</SectionTitle>
      {loaded && grants.length === 0 ? <EmptyState title={T.noGrants}>{T.noGrantsBody}</EmptyState> : null}
      {grants.length > 0 ? (
        <div className="rp-panel" role="list" aria-label={T.grantsTitle}>
          {grants.map((g, i) => (
            <div key={`${g.principal_id ?? ""}-${g.service}-${g.host}-${i}`} role="listitem" data-testid="grant-row" className="rp-line flex items-center gap-3 border-b px-4 py-3 last:border-b-0">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{g.service} <span className="rp-muted text-sm">· {g.display_name ?? g.principal_id ?? ""}</span></div>
                <div className="rp-muted truncate text-sm"><span className="rp-mono">{g.methods.join(", ")} {g.host}</span> · <span className="rp-mono">{g.paths.join(", ")}</span></div>
                <div className="rp-muted text-sm">{T.usesLeft}: {g.uses_left} · {T.endsAt}: {stamp(g.expires_at)} · {T.lastUsed}: {g.last_used_at ? stamp(g.last_used_at) : T.never}</div>
              </div>
              <span className="rp-tag" data-tone={g.active ? undefined : "idle"}>{g.active ? T.active : T.grantEnded}</span>
            </div>
          ))}
        </div>
      ) : null}

      {confirm ? <ConfirmDialog danger title={T.revokeTitle} description={`${confirm.display_name}. ${T.revokeBody}`} confirmLabel={T.revoke} cancelLabel={T.cancel} onConfirm={() => revoke(confirm)} onCancel={() => setConfirm(undefined)} /> : null}
    </>
  );
}

const resultText = (r: AgentReceipt): { text: string; bad: boolean } => {
  if (r.decision === "deny" || r.decision === "denied" || r.decision === "denied_by_owner") return { text: T.denied, bad: true };
  if (r.status === "ok" || r.status === "success" || r.status === "done") return { text: T.done, bad: false };
  if (r.status === "error" || r.status === "failed") return { text: T.failedResult, bad: true };
  return { text: r.decision === "approve" || r.decision === "approved" || r.decision === "approved_by_owner" ? T.approved : r.status || r.decision, bad: false };
};

function Activity() {
  const guard = useVaultGuard();
  const [list, setList] = useState<readonly AgentReceipt[]>([]);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    void guard(async () => {
      const [receipts, principals] = await Promise.all([agents.receipts(undefined, 50), agents.principals()]);
      setNames(new Map(principals.map((p) => [p.id, p.display_name])));
      setList(receipts); setLoaded(true);
    }, setNotice);
  }, [guard]);

  return (
    <>
      <SectionTitle>{T.activityTitle}</SectionTitle>
      {notice ? <Notice tone="bad" data-testid="agents-notice">{notice}</Notice> : null}
      {loaded && list.length === 0 ? <EmptyState title={T.noActivity}>{T.noActivityBody}</EmptyState> : null}
      {list.length > 0 ? (
        <div className="rp-panel" role="list" aria-label={T.activityTitle}>
          {list.map((r) => {
            const res = resultText(r);
            return (
              <div key={r.receipt_id} role="listitem" data-testid="receipt-row" className="rp-line flex items-center gap-3 border-b px-4 py-3 last:border-b-0">
                <span className="rp-faint w-40 flex-none text-sm">{stamp(r.at)}</span>
                <div className="min-w-0 flex-1">
                  <div><span className="rp-mono">{r.action}</span> <span className="rp-muted">· {r.service}</span></div>
                  <div className="rp-muted truncate text-sm">{names.get(r.principal_id) ?? r.principal_id} · <span className="rp-mono">{r.method} {r.target}{r.path}</span>{r.http_status ? ` · ${r.http_status}` : ""}</div>
                </div>
                <span className="rp-tag" data-tone={res.bad ? "bad" : undefined}>{res.text}</span>
              </div>
            );
          })}
        </div>
      ) : null}
    </>
  );
}
