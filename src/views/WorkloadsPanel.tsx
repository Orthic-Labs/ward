import { useCallback, useEffect, useState } from "react";
import { Button, Checkbox, ConfirmDialog, EmptyState, Field, FormStack, Input, Notice, SectionTitle, Select, Textarea } from "@rightkit/react-shell/react";
import { useEnrollment, type AgentDraft, type PairingReason, type ServiceDraft, type Workload } from "@rightkit/vault-ui";
import { vault, workloads } from "../lib/clients";
import { COPY } from "../copy";
import { copyText } from "../lib/clipboard";
import { errorText, useVaultGuard } from "../lib/session";

const T = COPY.workloads;

const stamp = (unix: number) => new Date(unix * 1000).toLocaleString();

/** The words for a refusal that ends the enrollment. */
const ENDED_TEXT: Partial<Record<PairingReason, string>> = { burned: T.burned, unknown: T.unknown };

/**
 * Workloads: the machines enrolled to run agents unattended. Enrolling is a short-code ceremony, as pairing a device is;
 * what the machine receives is a signed credential and individual credentials sealed to its own key. Nothing here shows or
 * asks for a secret.
 */
export default function WorkloadsPanel() {
  return (
    <>
      <SectionTitle>{T.title}</SectionTitle>
      <p className="rp-muted m-0 text-sm">{T.intro}</p>
      <WorkloadList />
      <Enroll />
    </>
  );
}

function WorkloadList() {
  const guard = useVaultGuard();
  const [list, setList] = useState<readonly Workload[]>([]);
  const [seq, setSeq] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [confirm, setConfirm] = useState<Workload | undefined>();
  const [listText, setListText] = useState<string | undefined>();
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const next = await guard(() => workloads.list(), setNotice);
    if (next) { setList(next.workloads); setSeq(next.revocation_seq); setLoaded(true); }
  }, [guard]);
  useEffect(() => { void load(); }, [load]);

  const revoke = (w: Workload) => {
    setConfirm(undefined); setNotice(""); setCopied(false);
    void guard(async () => { const r = await workloads.revoke(w.id); setListText(r.document); await load(); }, () => setNotice(T.failed));
  };
  const toggleList = () => {
    if (listText !== undefined) { setListText(undefined); return; }
    setCopied(false);
    void guard(async () => { setListText((await workloads.revocations()).document); }, () => setNotice(T.failed));
  };
  const copy = () => void guard(async () => { if (listText) { await copyText(listText); setCopied(true); } });

  return (
    <>
      <SectionTitle>{T.listTitle}</SectionTitle>
      {notice ? <Notice tone="bad" data-testid="workloads-notice">{notice}</Notice> : null}
      {loaded && list.length === 0 ? <EmptyState title={T.none}>{T.noneBody}</EmptyState> : null}
      {list.length > 0 ? (
        <div className="rp-panel" role="list" aria-label={T.listTitle}>
          {list.map((w) => (
            <div key={w.id} role="listitem" data-testid="workload-row" data-status={w.status} className="rp-line flex items-center gap-3 border-b px-4 py-3 last:border-b-0">
              <span className="rp-glyph" aria-hidden="true">{w.label.slice(0, 1)}</span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{w.label}</div>
                <div className="rp-muted text-sm">{T.expires} {stamp(w.expires_at)}{w.revoked_at ? ` · ${T.revokedOn} ${stamp(w.revoked_at)}` : ""}</div>
                <div className="rp-muted text-sm">{T.agents}: {w.agents.length ? w.agents.join(", ") : "-"} · {T.services}: {w.services}</div>
              </div>
              <span className="rp-tag" data-tone={w.status === "active" ? undefined : w.status === "revoked" ? "bad" : "idle"}>{T.status[w.status]}</span>
              {w.status === "revoked" ? null : <Button variant="danger" size="sm" data-testid="workload-revoke" aria-label={`${T.revoke} ${w.label}`} onClick={() => setConfirm(w)}>{T.revoke}</Button>}
            </div>
          ))}
        </div>
      ) : null}
      <p className="rp-muted m-0 text-sm">{T.listNote}</p>
      <div className="flex items-center gap-3">
        <Button variant="secondary" size="sm" data-testid="revocations-toggle" onClick={toggleList}>{listText === undefined ? T.revocationShow : T.revocationHide}</Button>
        <span className="rp-muted text-sm">{T.revocationSeq}: {seq}</span>
      </div>
      {listText !== undefined ? (
        <section className="rp-panel flex flex-col gap-3 p-5" data-testid="revocations" aria-label={T.revocationTitle}>
          <p className="rp-muted m-0 text-sm">{T.revocationNote}</p>
          <Field label={T.revocationDoc}>{(f) => (<Textarea {...f} data-testid="revocations-document" className="rp-mono" rows={4} readOnly spellCheck={false} value={listText} />)}</Field>
          <div><Button variant="secondary" data-testid="revocations-copy" onClick={copy}>{copied ? T.copied : T.copy}</Button></div>
        </section>
      ) : null}
      {confirm ? <ConfirmDialog danger title={T.revokeTitle} description={`${confirm.label}. ${T.revokeBody}`} confirmLabel={T.revoke} cancelLabel={T.cancel} onConfirm={() => revoke(confirm)} onCancel={() => setConfirm(undefined)} /> : null}
    </>
  );
}

function Enroll() {
  const guard = useVaultGuard();
  const [state, enrollment] = useEnrollment({
    workloads,
    vault,
    guard,
    words: { notJson: T.notJson, refusal: (reason, error) => ENDED_TEXT[reason] ?? (errorText(error) || T.failed) },
    copyText,
  });
  const { step, label, input, out, code, typed, days, grace, agents, connectors, items, busy, notice, copied } = state;
  const { reset, edit } = enrollment;
  const setInput = (value: string) => enrollment.type("input", value);
  const setTyped = (value: string) => enrollment.type("typed", value);
  const setDays = (value: string) => enrollment.type("days", value);
  const setGrace = (value: string) => enrollment.type("grace", value);
  const ready = enrollment.ready();
  const start = () => void enrollment.open();
  const begin = () => void enrollment.begin();
  const reveal = () => void enrollment.reveal();
  const issue = () => void enrollment.issue();
  const copy = () => void enrollment.copy();
  const patchAgent = (agent: number, patch: Partial<Omit<AgentDraft, "services">>) => edit({ type: "patch_agent", agent, patch });
  const patchService = (agent: number, service: number, patch: Partial<ServiceDraft>) => edit({ type: "patch_service", agent, service, patch });

  return (
    <>
      <SectionTitle>{T.enrollTitle}</SectionTitle>
      <section className="rp-panel flex flex-col gap-4 p-5" data-testid="enroll" data-step={step} aria-label={T.enrollTitle}>
        {notice ? <Notice tone="bad" data-testid="enroll-notice">{notice}</Notice> : null}

        {step === "list" ? (
          <>
            <p className="rp-muted m-0 text-sm">{T.enrollIntro}</p>
            <div><Button variant="primary" data-testid="enroll-start" disabled={busy} onClick={start}>{T.enrollTitle}</Button></div>
          </>
        ) : null}

        {step === "request" ? (
          <>
            <p className="m-0">{T.step1}</p>
            <Field label={T.request}>{(f) => (<Textarea {...f} data-testid="enroll-request" className="rp-mono" rows={3} spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} />)}</Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" data-testid="enroll-cancel" onClick={reset}>{T.cancel}</Button>
              <Button variant="primary" data-testid="enroll-begin" disabled={busy || input.trim() === ""} onClick={begin}>{T.begin}</Button>
            </div>
          </>
        ) : null}

        {step === "offer" ? (
          <>
            <p className="m-0">{T.step2}</p>
            <Field label={T.offer}>{(f) => (<Textarea {...f} data-testid="enroll-offer" className="rp-mono" rows={3} readOnly spellCheck={false} value={out} />)}</Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" data-testid="enroll-copy" onClick={copy}>{copied ? T.copied : T.copy}</Button>
              <Button variant="secondary" data-testid="enroll-cancel" onClick={reset}>{T.cancel}</Button>
              <Button variant="primary" data-testid="enroll-next" onClick={enrollment.offerShown}>{T.next}</Button>
            </div>
          </>
        ) : null}

        {step === "reveal" ? (
          <>
            <p className="m-0">{T.step3}</p>
            <Field label={T.reveal}>{(f) => (<Textarea {...f} data-testid="enroll-reveal" className="rp-mono" rows={3} spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} />)}</Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" data-testid="enroll-cancel" onClick={reset}>{T.cancel}</Button>
              <Button variant="primary" data-testid="enroll-show-code" disabled={busy || input.trim() === ""} onClick={reveal}>{T.showCode}</Button>
            </div>
          </>
        ) : null}

        {step === "scope" ? (
          <>
            <p className="m-0">{T.step4}</p>
            <div className="rp-panel p-4">
              <div className="rp-muted text-xs">{T.machine}: {label}</div>
              <div className="rp-muted text-xs">{T.code}</div>
              <div className="rp-mono text-2xl font-semibold" data-testid="enroll-code" aria-label={`${T.code}: ${code.split("").join(" ")}`}>{code}</div>
            </div>
            <Notice tone="info">{T.codeNote}</Notice>
            <FormStack>
              <Field label={T.typed}>{(f) => (<Input {...f} data-testid="enroll-typed" className="rp-mono" inputMode="numeric" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />)}</Field>
            </FormStack>

            <SectionTitle>{T.agentsTitle}</SectionTitle>
            {items.length === 0 ? <Notice tone="info" data-testid="enroll-no-items">{T.noItems}</Notice> : null}
            {agents.map((agent, a) => (
              <div key={a} className="rp-panel flex flex-col gap-3 p-4" data-testid="enroll-agent">
                <FormStack>
                  <Field label={T.agentName}>{(f) => (<Input {...f} data-testid="agent-name" value={agent.name} onChange={(e) => patchAgent(a, { name: e.target.value })} />)}</Field>
                  <Field label={T.harness}>{(f) => (<Input {...f} data-testid="agent-harness" value={agent.harness} onChange={(e) => patchAgent(a, { harness: e.target.value })} />)}</Field>
                  <Field label={T.executable} note={T.executableNote}>{(f) => (<Input {...f} data-testid="agent-executable" className="rp-mono" spellCheck={false} value={agent.executable} onChange={(e) => patchAgent(a, { executable: e.target.value })} />)}</Field>
                  <Field label={T.user}>{(f) => (<Input {...f} data-testid="agent-user" className="rp-mono" spellCheck={false} value={agent.user} onChange={(e) => patchAgent(a, { user: e.target.value })} />)}</Field>
                </FormStack>
                <div className="font-medium">{T.servicesTitle}</div>
                {agent.services.map((service, s) => {
                  const connector = connectors.find((c) => c.id === service.connector);
                  const item = items.find((i) => i.id === service.itemId);
                  return (
                    <div key={s} className="rp-panel flex flex-col gap-3 p-3" data-testid="enroll-service">
                      <FormStack>
                        <Field label={T.alias}>{(f) => (<Input {...f} data-testid="service-alias" className="rp-mono" spellCheck={false} value={service.alias} onChange={(e) => patchService(a, s, { alias: e.target.value })} />)}</Field>
                        <Field label={T.connector}>{(f) => (<Select {...f} data-testid="service-connector" label={T.connector} value={service.connector} onChange={(v: string) => patchService(a, s, { connector: v })} options={connectors.map((c) => ({ value: c.id, label: c.id }))} />)}</Field>
                        <Field label={T.item}>{(f) => (<Select {...f} data-testid="service-item" label={T.item} value={service.itemId} onChange={(v: string) => patchService(a, s, { itemId: v })} options={[{ value: "", label: T.pick }, ...items.map((i) => ({ value: i.id, label: i.title }))]} />)}</Field>
                        <Field label={T.field}>{(f) => (<Select {...f} data-testid="service-field" label={T.field} value={service.field} onChange={(v: string) => patchService(a, s, { field: v })} options={[{ value: "", label: T.pick }, ...(item?.secret_fields ?? []).map((name) => ({ value: name, label: name }))]} />)}</Field>
                        <Field label={T.uses}>{(f) => (<Input {...f} data-testid="service-uses" inputMode="numeric" value={service.uses} onChange={(e) => patchService(a, s, { uses: e.target.value })} />)}</Field>
                      </FormStack>
                      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
                        <legend className="rp-muted mb-1 p-0 text-sm">{T.actions}</legend>
                        {(connector?.actions ?? []).map((action) => (
                          <Checkbox key={action} label={action} checked={service.actions.includes(action)} onChange={(on: boolean) => edit({ type: "toggle_action", agent: a, service: s, action, on })} />
                        ))}
                      </fieldset>
                      {agent.services.length > 1 ? <div><Button variant="secondary" size="sm" data-testid="service-remove" onClick={() => edit({ type: "remove_service", agent: a, service: s })}>{T.removeService}</Button></div> : null}
                    </div>
                  );
                })}
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" data-testid="service-add" onClick={() => edit({ type: "add_service", agent: a })}>{T.addService}</Button>
                  {agents.length > 1 ? <Button variant="secondary" size="sm" data-testid="agent-remove" onClick={() => edit({ type: "remove_agent", agent: a })}>{T.removeAgent}</Button> : null}
                </div>
              </div>
            ))}
            <div><Button variant="secondary" size="sm" data-testid="agent-add" onClick={() => edit({ type: "add_agent" })}>{T.addAgent}</Button></div>

            <FormStack>
              <Field label={T.days} note={T.daysNote}>{(f) => (<Input {...f} data-testid="enroll-days" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />)}</Field>
              <Field label={T.grace} note={T.graceNote}>{(f) => (<Input {...f} data-testid="enroll-grace" inputMode="numeric" value={grace} onChange={(e) => setGrace(e.target.value)} />)}</Field>
            </FormStack>
            <Notice tone="info">{T.promise}</Notice>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" data-testid="enroll-cancel" disabled={busy} onClick={reset}>{T.cancel}</Button>
              <Button variant="primary" data-testid="enroll-issue" disabled={busy || !ready} onClick={issue}>{T.issue}</Button>
            </div>
          </>
        ) : null}

        {step === "package" ? (
          <>
            <p className="m-0">{T.step5}</p>
            <Field label={T.package}>{(f) => (<Textarea {...f} data-testid="enroll-package" className="rp-mono" rows={4} readOnly spellCheck={false} value={out} />)}</Field>
            <p className="rp-muted m-0 text-sm">{T.doneNote}</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" data-testid="enroll-copy" onClick={copy}>{copied ? T.copied : T.copy}</Button>
              <Button variant="primary" data-testid="enroll-done" onClick={() => { reset(); }}>{T.done}</Button>
            </div>
          </>
        ) : null}
      </section>
    </>
  );
}
