import { useState } from "react";
import { Button, Checkbox, ConfirmDialog, DescriptionList, Field, FormStack, Input, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { recoveryCopy } from "../copy/recovery";
import { recoveryAction, recoveryReady, useAccessCode, useBackupExport, useEmergencyKit, type RecoveryRefusal, type RecoveryStatus } from "@rightkit/vault-ui";
import { recovery } from "../lib/clients";
import { pickSave } from "../lib/files";
import { errorText, useVaultGuard } from "../lib/session";
import BackupPanel from "./BackupPanel";

const T = recoveryCopy;

const stamp = (unix: number) => new Date(unix * 1000).toLocaleString();
const codeText = (status: RecoveryStatus): string => (T.codes as Record<string, string>)[status.code] ?? status.code;
const stateText = (status: RecoveryStatus): string => (T.states as Record<string, string>)[status.state] ?? status.state;
const reasonText = (reason: string): string => (T.reasons as Record<string, string>)[reason] ?? reason;

/** The refusals of the recovery code calls that have wording of their own. */
const CODE_WORDS = {
  failed: T.failed,
  refusal: (reason: RecoveryRefusal, error: unknown): string => {
    if (reason === "offline") return T.offline;
    if (reason === "server_newer") return T.serverNewer;
    if (reason === "not_configured") return T.needServer;
    return errorText(error);
  },
};

const EXPORT_WORDS = {
  failed: T.failed,
  refusal: (reason: RecoveryRefusal, error: unknown): string => (reason === "exists" ? T.backupExists : errorText(error)),
};

const pickBackupTarget = () => pickSave({ title: T.backupSaveTitle, defaultPath: "rightpass-backup.rkbackup", filters: [{ name: T.backupFileType, extensions: ["rkbackup"] }] });

/**
 * The recovery view: the access recovery code, the Emergency Kit, the encrypted backup and the automatic backups. A
 * restore is not here: it is only possible on a device with no vault, so it is offered from the unlock screen. The engine
 * holds every key and makes every check. The Emergency Kit's Secret Key is in this window's state only while it is shown:
 * it is hidden when the timer ends, when the window is hidden and when the view unmounts. A new recovery code stays on
 * screen until the person confirms it is written down, and is gone when the view unmounts.
 */
export default function RecoveryView() {
  return (
    <div className="h-full overflow-y-auto p-6" data-testid="recovery-view">
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <Code />
        <Kit />
        <Backup />
        <BackupPanel />
      </div>
    </div>
  );
}

function Code() {
  const guard = useVaultGuard();
  const [{ status, issued, busy, notice }, code] = useAccessCode({ recovery, guard, words: CODE_WORDS });
  const [confirm, setConfirm] = useState(false);

  const issue = (rotate: boolean) => { setConfirm(false); void code.issue(rotate); };

  const rows = status ? [
    { label: T.generation, value: String(status.generation) },
    { label: T.confirmedAt, value: status.registered_at ? stamp(status.registered_at) : <span className="rp-muted">{T.never}</span> },
  ] : [];
  const ready = recoveryReady(status);

  if (issued) {
    return (
      <>
        <SectionTitle>{T.shownTitle}</SectionTitle>
        <section className="rp-panel flex flex-col gap-3 p-5" data-testid="recovery-issued">
          <p className="rp-muted m-0 text-sm">{T.shownBody}</p>
          <div className="rp-mono break-all text-lg" data-testid="recovery-code">{issued.code}</div>
          {issued.state_saved ? null : <Notice tone="warn" data-testid="recovery-not-saved">{T.notSaved}</Notice>}
          <div><Button variant="primary" data-testid="recovery-written" onClick={code.written}>{T.shownDone}</Button></div>
        </section>
      </>
    );
  }

  return (
    <>
      <SectionTitle>{T.codeTitle}</SectionTitle>
      <section className="rp-panel flex flex-col gap-4 p-5" data-testid="recovery-status" data-code={status?.code} aria-label={T.codeTitle}>
        <p className="rp-muted m-0 text-sm">{T.codeIntro}</p>
        {notice ? <Notice tone="bad" data-testid="recovery-notice">{notice}</Notice> : null}
        {status ? (
          <>
            <header className="flex items-center gap-3">
              <span className="rp-tag" data-tone={status.state === "stale" ? "bad" : status.state === "active" ? undefined : "idle"} data-testid="recovery-state">{stateText(status)}</span>
              <div className="min-w-0 flex-1" role="status" aria-live="polite" data-testid="recovery-code-text">{codeText(status)}</div>
            </header>
            {status.state === "stale" ? status.reasons.map((r) => <Notice key={r} tone="warn" data-testid="recovery-reason">{reasonText(r)}</Notice>) : null}
            {rows.length ? <DescriptionList dense items={rows} /> : null}
            {ready ? null : <Notice tone="info" data-testid="recovery-need-server">{T.needServer}</Notice>}
            <div className="flex gap-2">
              {recoveryAction(status) === "setup" ? (
                <Button variant="primary" data-testid="recovery-setup" disabled={busy || !ready} onClick={() => issue(false)}>{busy ? T.working : T.setup}</Button>
              ) : (
                <Button variant={status.state === "stale" ? "primary" : "secondary"} data-testid="recovery-rotate" disabled={busy || !ready} onClick={() => setConfirm(true)}>{busy ? T.working : T.rotate}</Button>
              )}
            </div>
          </>
        ) : null}
      </section>
      {confirm ? <ConfirmDialog title={T.rotateTitle} description={T.rotateBody} confirmLabel={T.confirm} cancelLabel={T.cancel} onConfirm={() => issue(true)} onCancel={() => setConfirm(false)} /> : null}
    </>
  );
}

function Kit() {
  const guard = useVaultGuard();
  const { kit, notice, value, secondsLeft, revealed, toggle } = useEmergencyKit({ recovery, guard });

  return (
    <>
      <SectionTitle>{T.kitTitle}</SectionTitle>
      <section className="rp-panel flex flex-col gap-3 p-5" data-testid="recovery-kit" aria-label={T.kitTitle}>
        <p className="rp-muted m-0 text-sm">{T.kitBody}</p>
        {notice ? <Notice tone="bad" data-testid="kit-notice">{notice}</Notice> : null}
        {kit ? (
          <>
            <div><div className="rp-muted text-xs">{T.kitAccount}</div><div className="rp-mono break-all" data-testid="kit-account">{kit.account}</div></div>
            <div><div className="rp-muted text-xs">{T.kitGeneration}</div><div className="rp-mono" data-testid="kit-generation">{kit.generation}</div></div>
            {kit.has_secret_key ? (
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="rp-muted text-xs">{T.kitSecretKey}</div>
                  <div className="rp-mono break-all" data-testid="kit-secret-key" data-state={revealed ? "revealed" : "hidden"}>{revealed ? value : T.kitHidden}</div>
                  {revealed ? <div className="rp-faint text-xs" data-testid="kit-timer">{T.kitHidesIn} {secondsLeft}{T.seconds}</div> : null}
                </div>
                <Button variant="ghost" size="sm" data-testid="kit-reveal" aria-pressed={revealed} onClick={() => void toggle()}>{revealed ? T.kitHide : T.kitReveal}</Button>
              </div>
            ) : <Notice tone="info" data-testid="kit-missing">{T.kitMissing}</Notice>}
          </>
        ) : null}
      </section>
    </>
  );
}

function Backup() {
  const guard = useVaultGuard();
  // `overwrite` is set for a path from the native save picker: the shell then has to accept the file the app writes there.
  const [{ path, overwrite, busy, notice, written }, backup] = useBackupExport({ recovery, guard, pickPath: pickBackupTarget, words: EXPORT_WORDS });

  return (
    <>
      <SectionTitle>{T.backupTitle}</SectionTitle>
      <section className="rp-panel flex flex-col gap-4 p-5" data-testid="recovery-backup" aria-label={T.backupTitle}>
        <p className="rp-muted m-0 text-sm">{T.backupBody}</p>
        {notice ? <Notice tone="bad" data-testid="backup-notice">{notice}</Notice> : null}
        {written ? <Notice tone="info" data-testid="backup-done">{T.backupDone} {T.backupBytes(written.bytes)}</Notice> : null}
        <FormStack>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <Field label={T.backupPath} note={T.backupPathNote}>{(f) => (<Input {...f} data-testid="backup-path" className="rp-mono" autoComplete="off" spellCheck={false} value={path} onChange={(e) => backup.setPath(e.target.value)} />)}</Field>
            </div>
            <Button variant="secondary" data-testid="backup-path-browse" disabled={busy} onClick={() => void backup.browse()}>{T.backupBrowse}</Button>
          </div>
          <Checkbox label={T.backupOverwrite} checked={overwrite} onChange={backup.setOverwrite} />
        </FormStack>
        <div><Button variant="primary" data-testid="backup-export" disabled={busy || !backup.ready()} onClick={() => void backup.run()}>{T.backupExport}</Button></div>
      </section>
    </>
  );
}
