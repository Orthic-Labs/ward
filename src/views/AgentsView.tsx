import { useRef, useState } from "react";
import { formatUnixDateTime } from "@rightkit/platform-ui";
import { Button, Checkbox, ConfirmDialog, DescriptionList, EmptyState, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { useVaultGuard, APPROVAL_USES, approvalDurationOptions, approvalLifetime, approvalMatchingCode, canAllowOutput, canRevokeAgent, isOneTimeApproval, isTruncatedExact, receiptOutcome, spanText, timeLeftText, useActivity, useApprovalCard, useApprovalQueue, useConfirm, useKillSwitch, usePrincipals, type AgentPrincipal, type AgentReceipt, type ApprovalRequest, type KillOutcome } from "@rightkit/vault-ui";
import { agents } from "../lib/clients";
import { AGENT_COPY as T, approvalWords } from "../copy/agents";
import GrantsPanel from "./GrantsPanel";
import PairAgent from "./PairAgent";
import WorkloadsPanel from "./WorkloadsPanel";

export type AgentsSection = "approvals" | "principals" | "workloads" | "activity";

/** The words for each length and use count the owner may approve. Every choice sends its count. */
const DURATION_LABELS: Readonly<Record<number, string>> = { 900: T.min15, 3600: T.hour1, 28800: T.hours8 };
const USE_LABELS: Readonly<Record<number, string>> = { 1: T.once, 10: T.tenUses };
const USES = APPROVAL_USES.map((uses) => ({ id: String(uses), uses, label: USE_LABELS[uses] }));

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
        {section === "principals" ? <><Principals /><GrantsPanel /></> : null}
        {section === "workloads" ? <WorkloadsPanel /> : null}
        {section === "activity" ? <Activity /> : null}
      </div>
    </div>
  );
}

/** What a stop or resume answered, in words. */
const KILL_TEXT: Record<KillOutcome, string> = { stopped: T.stopped, stop_not_saved: T.stopNotSaved, resumed: T.resumed, resume_failed: T.resumeFailed, failed: T.failed };

/** The owner's global stop. Both controls stay enabled: a stop can be issued at any time, and a resume at any time. */
function KillSwitch() {
  const guard = useVaultGuard();
  const [{ halted, busy, outcome }, killSwitch] = useKillSwitch({ agents, guard });
  const notice = outcome ? KILL_TEXT[outcome] : "";

  const status = halted === undefined ? T.killUnknown : halted ? T.killHalted : T.killOn;

  return (
    <section className="rp-panel flex flex-col gap-3 p-5" aria-label={T.killTitle} data-testid="agent-kill-switch">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 font-medium">{T.killTitle}</div>
        {halted === undefined ? null : <span className="rp-tag" data-tone={halted ? "bad" : undefined} data-testid="agent-halted-state">{halted ? T.stopped : T.killOn}</span>}
      </div>
      <p className="m-0 text-sm" data-testid="agent-kill-status">{status}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" data-testid="agent-stop" disabled={busy} onClick={() => void killSwitch.toggle(true)}>{T.stop}</Button>
        <Button variant="secondary" data-testid="agent-resume" disabled={busy} onClick={() => void killSwitch.toggle(false)}>{T.resume}</Button>
      </div>
      <p className="rp-muted m-0 text-sm">{T.killNote}</p>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{notice}</div>
      {notice ? <Notice tone={halted ? "warn" : "ok"} data-testid="agent-kill-notice">{notice}</Notice> : null}
    </section>
  );
}

function Approvals() {
  const guard = useVaultGuard();
  // Polled only while the window is visible; it catches up at once when it becomes visible again.
  const [{ requests, loaded, now, fresh, notice }, queue] = useApprovalQueue({ agents, guard });
  const announce = fresh.length ? `${T.newRequest}: ${fresh.join(", ")}` : "";

  return (
    <>
      <SectionTitle>{T.pendingTitle}</SectionTitle>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="approvals-live">{announce}</div>
      {notice ? <Notice tone="bad" data-testid="agents-notice">{notice}</Notice> : null}
      {loaded && requests.length === 0 ? <EmptyState title={T.none}>{T.noneBody}</EmptyState> : null}
      {requests.map((req, index) => (
        <ApprovalCard key={req.request_id} req={req} now={now} first={index === 0} onDecided={() => void queue.load()} />
      ))}
    </>
  );
}

function ApprovalCard({ req, now, first, onDecided }: { req: ApprovalRequest; now: number; first: boolean; onDecided: () => void }) {
  const guard = useVaultGuard();
  const [{ choosing, duration, uses, allowOutput, busy, notice }, card] = useApprovalCard({ agents, guard, words: T, onDecided });
  const cardRef = useRef<HTMLElement>(null);
  const name = req.principal.display_name;
  // A one-time request (an exact query and body, or an SSH signature) takes one use; the owner picks no duration.
  const oneTime = isOneTimeApproval(req);
  const lasts = approvalLifetime(req);
  // A truncated exact request must not be approved: the owner would approve text the window did not show in full.
  const exactIncomplete = isTruncatedExact(req);
  const matchingCode = approvalMatchingCode(req);
  const durations = approvalDurationOptions(req).map((seconds) => ({ seconds, label: DURATION_LABELS[seconds] }));
  const showAllowOutput = canAllowOutput(req);
  const checked = req.checked;
  const words = approvalWords(req);
  const statedReason = req.stated?.reason ?? req.reason;
  const statedTarget = req.stated?.claimed_target ?? req.target;

  const approveOnce = () => void card.approveOnce(req);
  const approve = () => void card.approve(req);
  const close = () => { card.choose(false); window.setTimeout(() => cardRef.current?.querySelector<HTMLButtonElement>("[data-testid='approval-deny']")?.focus(), 0); };

  return (
    <article ref={cardRef} className="rp-panel flex flex-col gap-4 p-5" data-testid="approval-card" data-request-id={req.request_id} aria-label={`${T.who}: ${name}`}>
      <header className="flex items-center gap-3">
        <span className="rp-glyph" aria-hidden="true">{name.slice(0, 1)}</span>
        <div className="min-w-0 flex-1">
          <div className="font-medium">{name}</div>
          <div className="rp-muted text-sm">{req.principal.harness} · {T.expires}: {timeLeftText(req.expires_at, now, T)}</div>
        </div>
        {matchingCode ? (
          <div className="text-right" data-testid="approval-code">
            <div className="rp-muted text-xs">{T.matchingCode}</div>
            <div className="rp-mono text-lg font-semibold tracking-widest">{matchingCode}</div>
          </div>
        ) : null}
      </header>
      <div className="rp-muted text-xs font-medium uppercase tracking-wide">{T.checkedTitle}</div>
      <DescriptionList
        dense
        items={[
          { label: T.operation, value: words.does },
          { label: T.service, value: req.service },
          { label: T.request, value: req.plan
            ? <span className="rp-mono">{req.plan.method} {req.plan.host}{req.plan.path} ({req.plan.connector}: {req.plan.action})</span>
            : <span className="rp-muted">{T.noPlan}</span> },
          ...(checked?.command ? [{ label: T.command, value: <span className="rp-mono">{checked.command}</span> }] : []),
          ...(checked?.command_directory ? [{ label: T.commandDir, value: <span className="rp-mono">{checked.command_directory}</span> }] : []),
          ...(checked?.command_variable ? [{ label: T.commandVar, value: <span className="rp-mono">{checked.command_variable}</span> }] : []),
          ...(checked?.fill_target ? [{ label: T.fillTarget, value: <span className="rp-mono">{checked.fill_target}</span> }] : []),
          ...(checked?.use === "token" ? [
            ...(checked.host ? [{ label: T.tokenService, value: <span className="rp-mono">{checked.host}</span> }] : []),
            { label: T.tokenRights, value: <span className="rp-mono">{Object.entries(checked.permissions ?? {}).map(([what, right]) => `${what}: ${right}`).join(", ") || T.noTarget}</span> },
            { label: T.tokenRepositories, value: checked.repositories?.length ? <span className="rp-mono">{checked.repositories.join(", ")}</span> : T.tokenAllRepositories },
          ] : []),
          ...(checked?.tier === 2 ? [{ label: T.duration, value: T.tier2Cap }] : []),
          { label: T.task, value: <span className="rp-mono">{req.task_id}</span> },
          // A one-time approval shows how long it lasts: a fixed window for an exact request, and until the request
          // expires for an SSH signature (the engine creates no grant for either).
          lasts.kind === "window"
            ? { label: T.duration, value: T.spanMinutes(lasts.seconds / 60) }
            : lasts.kind === "until_expiry"
              ? { label: T.expires, value: timeLeftText(lasts.expiresAt, now, T) }
              : { label: T.asked, value: lasts.seconds ? spanText(lasts.seconds, T) : <span className="rp-muted">{T.noTarget}</span> },
        ]}
      />
      <div className="rp-muted text-xs font-medium uppercase tracking-wide">{T.statedTitle}</div>
      <DescriptionList
        dense
        items={[
          { label: T.target, value: statedTarget ? <span className="rp-mono">{statedTarget}</span> : <span className="rp-muted">{T.noTarget}</span> },
          { label: T.reason, value: statedReason },
        ]}
      />
      <Notice tone={words.warn ? "warn" : "info"} data-testid="approval-gets">{words.gets}</Notice>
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
            {durations.map((d) => (
              <label key={d.seconds} className="flex items-center gap-2">
                <input type="radio" name={`dur-${req.request_id}`} data-testid={`approve-duration-${d.seconds}`} checked={duration === d.seconds} onChange={() => card.chooseDuration(d.seconds)} autoFocus={d.seconds === durations[0]?.seconds} />
                {d.label}
              </label>
            ))}
          </fieldset>
          <fieldset className="m-0 flex flex-wrap items-center gap-4 border-0 p-0">
            <legend className="rp-muted mb-1 p-0 text-sm">{T.uses}</legend>
            {USES.map((u) => (
              <label key={u.id} className="flex items-center gap-2">
                <input type="radio" name={`uses-${req.request_id}`} data-testid={`approve-uses-${u.id}`} checked={uses === u.uses} onChange={() => card.chooseUses(u.uses)} />
                {u.label}
              </label>
            ))}
          </fieldset>
          {showAllowOutput ? (
            <div data-testid="approve-allow-output">
              <Checkbox label={T.allowOutput} checked={allowOutput} onChange={card.setAllowOutput} />
              {allowOutput ? <Notice tone="warn" data-testid="approve-output-warning">{T.outputWarning}</Notice> : null}
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" data-testid="approve-back" onClick={close}>{T.back}</Button>
            <Button variant="secondary" data-testid="approve-confirm" disabled={busy || !card.ready(req)} onClick={approve}>{T.confirmApprove}</Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-2">
          {oneTime ? (
            <Button variant="secondary" data-testid="approval-approve-once" disabled={busy || exactIncomplete} aria-label={`${T.approveOnce} ${name}`} onClick={approveOnce}>{T.approveOnce}</Button>
          ) : (
            <Button variant="secondary" data-testid="approval-approve" disabled={busy} aria-label={`${T.approve} ${name}`} onClick={() => card.choose(true)}>{T.approve}</Button>
          )}
          {/* Deny is the default: it takes focus on the first card, and nothing is approved without an explicit choice. */}
          <Button variant="primary" data-testid="approval-deny" autoFocus={first} disabled={busy} aria-label={`${T.deny} ${name}`} onClick={() => void card.deny(req)}>{T.deny}</Button>
        </div>
      )}
    </article>
  );
}

function Principals() {
  const guard = useVaultGuard();
  const [{ list, grants, loaded, notice }, principals] = usePrincipals({ agents, guard, words: T });
  const [pairing, setPairing] = useState(false);
  const [paired, setPaired] = useState(false);
  const [{ pending: confirm }, revoking] = useConfirm<AgentPrincipal>((p) => {
    setPaired(false);
    void principals.revoke(p);
  });

  return (
    <>
      <SectionTitle>{T.principalsTitle}</SectionTitle>
      {notice ? <Notice tone="bad" data-testid="agents-notice">{notice}</Notice> : null}
      {paired ? <Notice tone="ok" data-testid="pair-done">{T.paired}</Notice> : null}
      {pairing ? (
        <PairAgent
          onPaired={() => { setPairing(false); setPaired(true); void principals.load(); }}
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
                <div className="rp-muted text-sm">{p.harness} · {T.pairedOn} {formatUnixDateTime(p.paired_at)}</div>
                <div className="rp-muted truncate text-sm">{T.program}: <span className="rp-mono">{p.peer.executable}</span> · {T.runsAs}: {p.peer.user ?? "-"}</div>
                <div className="rp-muted text-sm">{p.connected ? T.connected : T.notConnected} · {T.sshKeys}: {p.ssh_key_count || T.noSshKeys}</div>
                <div className="rp-muted text-sm">{T.services}: {p.services.length ? p.services.join(", ") : T.noServices}</div>
              </div>
              <span className="rp-tag" data-tone={p.status === "active" ? undefined : "idle"}>{p.status === "active" ? T.active : p.status === "revoked" ? T.revoked : p.status}</span>
              {canRevokeAgent(p) ? <Button variant="danger" size="sm" data-testid="principal-revoke" aria-label={`${T.revoke} ${p.display_name}`} onClick={() => revoking.ask(p)}>{T.revoke}</Button> : null}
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
                <div className="rp-muted text-sm">{T.usesLeft}: {g.uses_left} · {T.endsAt}: {formatUnixDateTime(g.expires_at)} · {T.lastUsed}: {g.last_used_at ? formatUnixDateTime(g.last_used_at) : T.never}</div>
              </div>
              <span className="rp-tag" data-tone={g.active ? undefined : "idle"}>{g.active ? T.active : T.grantEnded}</span>
            </div>
          ))}
        </div>
      ) : null}

      {confirm ? <ConfirmDialog danger title={T.revokeTitle} description={`${confirm.display_name}. ${T.revokeBody}`} confirmLabel={T.revoke} cancelLabel={T.cancel} onConfirm={revoking.confirm} onCancel={revoking.cancel} /> : null}
    </>
  );
}

/** The words for a receipt's outcome. The rule for which outcome it is lives in @rightkit/vault-ui. */
const resultText = (r: AgentReceipt): { text: string; bad: boolean } => {
  const o = receiptOutcome(r);
  const text = o.outcome === "denied" ? T.denied : o.outcome === "done" ? T.done : o.outcome === "failed" ? T.failedResult : o.outcome === "approved" ? T.approved : o.detail;
  return { text, bad: o.bad };
};

function Activity() {
  const guard = useVaultGuard();
  const [{ list, loaded, notice }, activity] = useActivity({ agents, guard });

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
                <span className="rp-faint w-40 flex-none text-sm">{formatUnixDateTime(r.at)}</span>
                <div className="min-w-0 flex-1">
                  <div><span className="rp-mono">{r.action}</span> <span className="rp-muted">· {r.service}</span></div>
                  <div className="rp-muted truncate text-sm">{activity.nameOf(r.principal_id)} · <span className="rp-mono">{r.method} {r.target}{r.path}</span>{r.http_status ? ` · ${r.http_status}` : ""}</div>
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
