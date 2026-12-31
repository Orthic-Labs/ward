import { useState } from "react";
import { formatUnixDateTime } from "@rightkit/platform-ui";
import { Button, ConfirmDialog, DescriptionList, EmptyState, Field, FormStack, Input, Notice, SectionTitle, Textarea } from "@rightkit/react-shell/react";
import { COPY } from "../copy";
import { useVaultGuard, canRevokeDevice, pairingRefusal, shortId, spacedCode, syncIssues, syncNowAllowed, syncRetryAt, syncSettingsReady, syncSeverity, useConfirm, usePairing, useSyncConflicts, useSyncDevices, useSyncSettings, useSyncStatus, type ConflictField, type ConflictHead, type PairingReason, type SyncDevice, type SyncIssue, type SyncStatus, type VaultConflict } from "@rightkit/vault-ui";
import { sync } from "../lib/clients";
import { copyText } from "../lib/clipboard";
import { fieldWords } from "./ItemHistory";
import { offersSignIn, SignInAgain, type SigningInAgain } from "./SignInAgain";

const T = COPY.sync;
export type SyncSection = "sync" | "devices";

const codeText = (status: SyncStatus): string => (T.codes as Record<string, string>)[status.code] ?? status.message;
const stateText = (status: SyncStatus): string => (T.states as Record<string, string>)[status.state] ?? status.state;
const issueText = ({ id, count }: SyncIssue): string => {
  switch (id) {
    case "not_member": return T.notMember;
    case "conflicts": return T.counts.conflicts(count);
    case "delete_conflicts": return T.counts.deleteConflicts(count);
    case "deferred_exports": return T.counts.deferred(count);
    case "diverged_exports": return T.counts.diverged(count);
    case "rotation_owed": return T.counts.rotation(count);
    case "rejected_ops": return T.counts.rejected(count);
    case "missing_items": return T.counts.missing(count);
    case "refused": return T.counts.refused(count);
  }
};

/** Sync status, conflicts, devices and pairing. No key, secret or vault content crosses this view except the non-secret summaries a conflict shows. */
export default function SyncView({ section, again, onExport }: { section: SyncSection; again: SigningInAgain; onExport: () => void }) {
  return (
    <div className="h-full overflow-y-auto p-6" data-testid={`sync-${section}`}>
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        {section === "sync" ? <><Status again={again} onExport={onExport} /><Settings /><Conflicts /></> : null}
        {section === "devices" ? <><Devices /><Pair /></> : null}
      </div>
    </div>
  );
}

function Status({ again, onExport }: { again: SigningInAgain; onExport: () => void }) {
  const guard = useVaultGuard();
  const [{ status, busy, notice }, control] = useSyncStatus({ sync, guard, words: T });

  const off = status?.state === "off";
  const severity = syncSeverity(status);
  const retryAt = status ? syncRetryAt(status) : undefined;
  const rows = status && !off ? [
    { label: T.server, value: status.host ? <span className="rp-mono">{status.host}</span> : <span className="rp-muted">{T.never}</span> },
    { label: T.lastSync, value: status.last_sync_at ? formatUnixDateTime(status.last_sync_at) : <span className="rp-muted">{T.never}</span> },
    ...(retryAt !== undefined ? [{ label: T.retryAt, value: formatUnixDateTime(retryAt) }] : []),
    { label: T.pending, value: String(status.pending_ops ?? 0) },
    { label: T.devices, value: String(status.active_devices ?? 0) },
    { label: T.thisDevice, value: status.device_id ? <span className="rp-mono">{shortId(status.device_id)}</span> : "" },
  ] : [];
  const counts = syncIssues(status).map(issueText);

  return (
    <>
      <SectionTitle>{T.statusTitle}</SectionTitle>
      {notice ? <Notice tone="bad" data-testid="sync-notice">{notice}</Notice> : null}
      {status ? (
        <section className="rp-panel flex flex-col gap-4 p-5" data-testid="sync-status" data-code={status.code} aria-label={T.statusTitle}>
          <header className="flex items-center gap-3">
            <span className="rp-tag" data-tone={severity === "ok" ? undefined : severity} data-testid="sync-state">{stateText(status)}</span>
            <div className="min-w-0 flex-1" role="status" aria-live="polite" data-testid="sync-code-text">{codeText(status)}</div>
            <Button variant="secondary" size="sm" data-testid="sync-now" disabled={!syncNowAllowed(status, busy)} onClick={() => void control.now()}>{busy ? T.syncing : T.now}</Button>
          </header>
          {rows.length ? <DescriptionList dense items={rows} /> : null}
          {status.root_rotation_owed ? <Notice tone="warn" data-testid="sync-root-owed">{T.rootOwed}</Notice> : null}
          {status.problem ? <Notice tone="warn" data-testid="sync-problem">{T.problem}: {status.problem}</Notice> : null}
          {counts.map((line) => <Notice key={line} tone="info" data-testid="sync-count">{line}</Notice>)}
        </section>
      ) : null}
      {status && offersSignIn(status.code) ? <SignInAgain code={status.code} again={again} onExport={onExport} /> : null}
    </>
  );
}

/** What the last write of the settings reads as. */
const DONE_TEXT = { saved: T.settings.saved, token_stored: T.settings.tokenStored, token_cleared: T.settings.tokenCleared };

/**
 * The sync server and its token. The host is written to the engine's settings file; the token goes to the system key
 * store and is write-only: nothing here, and nothing the engine returns, ever holds it after the call.
 */
function Settings() {
  const guard = useVaultGuard();
  const [state, settings] = useSyncSettings({ sync, guard, words: T });
  const { host, token, tokenPresent, loaded, notice, done } = state;
  const can = syncSettingsReady(state);
  const info = done ? DONE_TEXT[done] : "";

  // Only for people who run a server; whoever signed in on the website never needs it.
  return (
    <details data-testid="sync-settings-open">
      <summary className="cursor-pointer text-sm font-semibold">{T.settingsTitle}</summary>
      <section className="rp-panel mt-3 flex flex-col gap-4 p-5" data-testid="sync-settings" aria-label={T.settingsTitle}>
        <p className="rp-muted m-0 text-sm">{T.settings.intro}</p>
        {notice ? <Notice tone="bad" data-testid="settings-notice">{notice}</Notice> : null}
        {info ? <Notice tone="info" data-testid="settings-info">{info}</Notice> : null}
        <FormStack>
          <Field label={T.settings.host} note={T.settings.hostNote}>{(f) => (<Input {...f} data-testid="settings-host" className="rp-mono" autoComplete="off" spellCheck={false} disabled={!loaded} value={host} onChange={(e) => settings.setHost(e.target.value)} />)}</Field>
          <div><Button variant="primary" data-testid="settings-save-host" disabled={!can.saveHost} onClick={() => void settings.saveHost()}>{T.settings.save}</Button></div>
          <div className="rp-muted text-sm" data-testid="settings-token-state">{tokenPresent ? T.settings.tokenSet : T.settings.tokenNone}</div>
          <Field label={T.settings.tokenNew} note={T.settings.tokenNote}>{(f) => (<Input {...f} data-testid="settings-token" className="rp-mono" type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => settings.setToken(e.target.value)} />)}</Field>
          <div className="flex gap-2">
            <Button variant="primary" data-testid="settings-save-token" disabled={!can.saveToken} onClick={() => void settings.saveToken()}>{T.settings.tokenSave}</Button>
            <Button variant="secondary" data-testid="settings-clear-token" disabled={!can.clearToken} onClick={() => void settings.clearToken()}>{T.settings.tokenClear}</Button>
          </div>
        </FormStack>
      </section>
    </details>
  );
}

const headTitle = (h: ConflictHead): string => (h.tombstone ? T.deleted : h.summary?.title || T.noTitle);

const differenceName = (f: ConflictField): string =>
  f.place === "item" ? (T.parts as Record<string, string>)[f.name] ?? f.name : f.name.startsWith("x.") ? T.customField : fieldWords(f.name);
/** Parts that are named without their value: an id or a structure, or what the version's own heading shows. */
const NAMED_ONLY: ReadonlySet<string> = new Set(["kind", "template", "sections", "title", "username"]);
const changedIn = (c: VaultConflict): readonly ConflictField[] => (c.fields ?? []).filter((f) => f.changed);
function differenceValue(f: ConflictField, head: number): string | undefined {
  if (f.secret || !f.values || (f.place === "item" && NAMED_ONLY.has(f.name))) return undefined;
  const value = f.values[head];
  if (typeof value === "boolean") return value ? T.yes : T.no;
  return (Array.isArray(value) ? value.join(", ") : typeof value === "string" ? value : "") || T.emptyValue;
}

function Conflicts() {
  const guard = useVaultGuard();
  const [{ list, loaded, notice }, conflicts] = useSyncConflicts({ sync, guard, words: T });
  const [{ pending: pick }, picking] = useConfirm<{ conflict: VaultConflict; head: ConflictHead }>(({ conflict, head }) => void conflicts.resolve(conflict, head));

  return (
    <>
      <SectionTitle>{T.conflictsTitle}</SectionTitle>
      {notice ? <Notice tone="bad" data-testid="conflicts-notice">{notice}</Notice> : null}
      {loaded && list.length === 0 ? <EmptyState title={T.noConflicts}>{T.noConflictsBody}</EmptyState> : null}
      {list.map((c) => (
        <article key={c.id} className="rp-panel flex flex-col gap-3 p-5" data-testid="conflict-card" data-item-id={c.id} aria-label={c.heads.map(headTitle).join(" / ")}>
          <p className="rp-muted m-0 text-sm">{T.conflictBody}</p>
          {changedIn(c).length > 0 ? <p className="m-0 text-sm" data-testid="conflict-differs"><span className="rp-muted">{T.differs}: </span>{changedIn(c).map((f) => (f.secret ? `${differenceName(f)} (${T.hiddenValue})` : differenceName(f))).join(", ")}</p> : null}
          {c.heads.map((h, at) => (
            <div key={h.revision} className="rp-line flex items-center gap-3 border-t pt-3" data-testid="conflict-head">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{headTitle(h)}</div>
                <div className="rp-muted text-sm">
                  {h.summary?.username ? `${h.summary.username} · ` : ""}{T.updated} {formatUnixDateTime(h.updated_at)}
                </div>
                {h.tombstone ? null : changedIn(c).map((f) => [f, differenceValue(f, at)] as const).filter(([, value]) => value !== undefined).map(([f, value]) => (
                  <div key={`${f.place}:${f.name}`} className="text-sm" style={{ overflowWrap: "anywhere" }} data-testid="conflict-value"><span className="rp-muted">{differenceName(f)}: </span>{value}</div>
                ))}
              </div>
              <Button variant="secondary" size="sm" data-testid="conflict-keep" aria-label={`${T.keepLabel} ${formatUnixDateTime(h.updated_at)}: ${headTitle(h)}`} onClick={() => picking.ask({ conflict: c, head: h })}>{T.keep}</Button>
            </div>
          ))}
        </article>
      ))}
      {pick ? (
        <ConfirmDialog
          title={T.resolveTitle}
          description={`${headTitle(pick.head)}. ${pick.head.tombstone ? T.resolveDelete : T.resolveBody}`}
          confirmLabel={T.keep}
          cancelLabel={T.cancel}
          onConfirm={picking.confirm}
          onCancel={picking.cancel}
        />
      ) : null}
    </>
  );
}

function Devices() {
  const guard = useVaultGuard();
  const [{ list, loaded, off, notice, rotated }, devices] = useSyncDevices({ sync, guard, words: T });
  // The master password, typed in the removal question. Kept no longer than the question is open.
  const [password, setPassword] = useState("");
  const [{ pending: confirm }, revoking] = useConfirm<SyncDevice>((d) => {
    void devices.revoke(d, password);
    setPassword("");
  });
  const info = rotated === undefined ? "" : T.revokeDone(rotated);

  return (
    <>
      <SectionTitle>{T.devicesTitle}</SectionTitle>
      {notice ? <Notice tone="bad" data-testid="devices-notice">{notice}</Notice> : null}
      {info ? <Notice tone="info" data-testid="devices-info">{info}</Notice> : null}
      {loaded && list.length === 0 ? <EmptyState title={T.noDevices}>{off ? T.codes.not_configured : T.noDevicesBody}</EmptyState> : null}
      {list.length > 0 ? (
        <div className="rp-panel" role="list" aria-label={T.devicesTitle}>
          {list.map((d) => (
            <div key={d.id} role="listitem" data-testid="device-row" data-device-id={d.id} className="rp-line flex items-center gap-3 border-b px-4 py-3 last:border-b-0">
              <span className="rp-glyph" aria-hidden="true">{d.id.slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{[d.this_device ? T.you : "", d.root ? T.root : "", d.recovery ? T.recoveryDevice : ""].filter(Boolean).join(" · ") || T.otherDevice}</div>
                <div className="rp-muted text-sm">
                  {T.code} <span className="rp-mono">{shortId(d.id)}</span> · {T.approvedBy} <span className="rp-mono">{shortId(d.approved_by)}</span>
                  {d.revoked_by ? <> · {T.removedBy} <span className="rp-mono">{shortId(d.revoked_by)}</span></> : null}
                </div>
              </div>
              <span className="rp-tag" data-tone={d.status === "active" ? undefined : "idle"}>{d.status === "active" ? T.active : T.revoked}</span>
              {canRevokeDevice(d) ? (
                <Button variant="danger" size="sm" data-testid="device-revoke" aria-label={`${T.revoke} ${shortId(d.id)}`} onClick={() => revoking.ask(d)}>{T.revoke}</Button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      {confirm ? <ConfirmDialog danger title={T.revokeTitle} description={
        <span className="flex flex-col gap-3">
          <span>{`${shortId(confirm.id)}. ${T.revokeBody}`}</span>
          <label className="flex flex-col gap-1">
            {T.revokePassword}
            <Input data-testid="device-revoke-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        </span>
      } confirmLabel={T.revoke} cancelLabel={T.cancel} onConfirm={revoking.confirm} onCancel={() => { setPassword(""); revoking.cancel(); }} /> : null}
    </>
  );
}

/** The words for each reason a refusal ends or stalls the pairing. Reasons without words here show the engine's message. */
const PAIR_REFUSALS: Partial<Record<PairingReason, string>> = { burned: T.pair.burned, unknown: T.pair.unknown, expired: T.pair.expired, no_host: T.pair.noHost };

/**
 * Pairing, approver side. Either the sync server carries the messages (the new device pastes an invitation) or the
 * person carries them by hand, and the person compares a six-digit code. The code is what authorises the new device:
 * a message carried by anything in between cannot make the two codes agree.
 */
function Pair() {
  const guard = useVaultGuard();
  const [state, pairing] = usePairing({
    sync,
    guard,
    words: { notJson: T.pair.notJson, refusal: pairingRefusal(PAIR_REFUSALS, T.failed) },
    copyText,
  });
  const { step, input, typed, out, code, busy, notice, copied } = state;
  const [{ status }] = useSyncStatus({ sync, guard, words: T });
  const { reset, setInput, setTyped } = pairing;
  const ready = pairing.ready();
  const invite = () => void pairing.invite();
  const begin = () => void pairing.begin();
  const reveal = () => void pairing.reveal();
  const check = () => void pairing.check();
  const finish = () => void pairing.finish();
  const copy = () => void pairing.copy();

  return (
    <>
      <SectionTitle>{T.pairTitle}</SectionTitle>
      <section className="rp-panel flex flex-col gap-4 p-5" data-testid="pair" data-step={step} aria-label={T.pairTitle}>
        <p className="rp-muted m-0 text-sm">{T.pair.intro}</p>
        {notice ? <Notice tone="bad" data-testid="pair-notice">{notice}</Notice> : null}

        {step === "request" ? (
          <FormStack>
            {status?.configured ? (
              <>
                <div className="flex flex-col gap-2">
                  <div><Button variant="primary" data-testid="pair-invite" disabled={busy} onClick={invite}>{T.pair.viaServer}</Button></div>
                  <p className="rp-muted m-0 text-sm">{T.pair.serverNote}</p>
                </div>
                <p className="m-0">{T.pair.byHand}</p>
              </>
            ) : status ? <p className="m-0" data-testid="pair-no-server">{T.pair.noServer}</p> : null}
            <p className="m-0">{T.pair.stepRequest}</p>
            <Field label={T.pair.request}>{(f) => (<Textarea {...f} data-testid="pair-request" className="rp-mono" rows={3} spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} />)}</Field>
            <div><Button variant="secondary" data-testid="pair-begin" disabled={busy || !ready} onClick={begin}>{T.pair.begin}</Button></div>
          </FormStack>
        ) : null}

        {step === "invite" ? (
          <FormStack>
            <p className="m-0">{T.pair.stepInvite}</p>
            <Field label={T.pair.invitation}>{(f) => (<Textarea {...f} data-testid="pair-invitation" className="rp-mono" rows={3} readOnly spellCheck={false} value={out} />)}</Field>
            <p className="rp-muted m-0 text-sm" role="status" aria-live="polite">{T.pair.waitingRequest}</p>
            <div className="flex gap-2">
              <Button variant="secondary" data-testid="pair-copy" onClick={copy}>{copied ? T.pair.copied : T.pair.copy}</Button>
              <Button variant="secondary" data-testid="pair-cancel" onClick={reset}>{T.pair.cancel}</Button>
            </div>
          </FormStack>
        ) : null}

        {step === "waiting" ? (
          <FormStack>
            <p className="m-0" role="status" aria-live="polite" data-testid="pair-waiting">{T.pair.waitingSignature}</p>
            <div><Button variant="secondary" data-testid="pair-cancel" onClick={reset}>{T.pair.cancel}</Button></div>
          </FormStack>
        ) : null}

        {step === "offer" ? (
          <FormStack>
            <p className="m-0">{T.pair.stepOffer}</p>
            <Field label={T.pair.offer}>{(f) => (<Textarea {...f} data-testid="pair-offer" className="rp-mono" rows={3} readOnly spellCheck={false} value={out} />)}</Field>
            <div className="flex gap-2">
              <Button variant="secondary" data-testid="pair-copy" onClick={copy}>{copied ? T.pair.copied : T.pair.copy}</Button>
              <Button variant="primary" data-testid="pair-next" onClick={pairing.offerShown}>{T.pair.begin}</Button>
            </div>
          </FormStack>
        ) : null}

        {step === "reveal" ? (
          <FormStack>
            <p className="m-0">{T.pair.stepReveal}</p>
            <Field label={T.pair.reveal}>{(f) => (<Textarea {...f} data-testid="pair-reveal" className="rp-mono" rows={3} spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} />)}</Field>
            <div><Button variant="primary" data-testid="pair-show-code" disabled={busy || !ready} onClick={reveal}>{T.pair.showCode}</Button></div>
          </FormStack>
        ) : null}

        {step === "code" ? (
          <FormStack>
            <p className="m-0">{T.pair.stepCode}</p>
            <div>
              <div className="rp-muted text-xs">{T.pair.code}</div>
              <div className="rp-mono text-2xl font-semibold" data-testid="pair-code" aria-label={`${T.pair.code}: ${spacedCode(code)}`}>{code}</div>
            </div>
            <Notice tone="info">{T.pair.codeNote}</Notice>
            <Field label={T.pair.typed}>{(f) => (<Input {...f} data-testid="pair-typed" className="rp-mono" inputMode="numeric" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />)}</Field>
            <div className="flex gap-2">
              <Button variant="secondary" data-testid="pair-cancel" onClick={reset}>{T.pair.cancel}</Button>
              <Button variant="primary" data-testid="pair-check" disabled={busy || !ready} onClick={check}>{T.pair.check}</Button>
            </div>
          </FormStack>
        ) : null}

        {step === "draft" ? (
          <FormStack>
            <p className="m-0">{T.pair.stepDraft}</p>
            <Field label={T.pair.draft}>{(f) => (<Textarea {...f} data-testid="pair-draft" className="rp-mono" rows={3} readOnly spellCheck={false} value={out} />)}</Field>
            <div><Button variant="secondary" data-testid="pair-copy" onClick={copy}>{copied ? T.pair.copied : T.pair.copy}</Button></div>
            <Field label={T.pair.signature}>{(f) => (<Input {...f} data-testid="pair-signature" className="rp-mono" autoComplete="off" spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} />)}</Field>
            <div className="flex gap-2">
              <Button variant="secondary" data-testid="pair-cancel" disabled={busy} onClick={reset}>{T.pair.cancel}</Button>
              <Button variant="primary" data-testid="pair-finish" disabled={busy || !ready} onClick={finish}>{T.pair.finish}</Button>
            </div>
          </FormStack>
        ) : null}

        {step === "bundle" ? (
          <FormStack>
            <p className="m-0">{T.pair.stepBundle}</p>
            <Field label={T.pair.bundle}>{(f) => (<Textarea {...f} data-testid="pair-bundle" className="rp-mono" rows={4} readOnly spellCheck={false} value={out} />)}</Field>
            <div className="flex gap-2">
              <Button variant="secondary" data-testid="pair-copy" onClick={copy}>{copied ? T.pair.copied : T.pair.copy}</Button>
              <Button variant="primary" data-testid="pair-bundle-done" onClick={pairing.bundleDone}>{T.pair.begin}</Button>
            </div>
          </FormStack>
        ) : null}

        {step === "done" ? (
          <div className="flex flex-col gap-3">
            <Notice tone="info" data-testid="pair-done">{T.pair.done}</Notice>
            <div><Button variant="secondary" data-testid="pair-again" onClick={reset}>{T.pair.again}</Button></div>
          </div>
        ) : null}
      </section>
    </>
  );
}
