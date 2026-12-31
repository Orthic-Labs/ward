import { formatUnixDateTime } from "@rightkit/platform-ui";
import { Button, DescriptionList, Field, FormStack, Input, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { recoveryCopy } from "../copy/recovery";
import { BACKUP_EXTENSION, backupForm, errorText, useVaultGuard, useBackupPanel, type BackupPanelWords } from "@rightkit/vault-ui";
import { backup } from "../lib/clients";
import { pickFile, pickFolder } from "../lib/files";

const T = recoveryCopy;
const A = recoveryCopy.backupAuto;

const WORDS: BackupPanelWords = {
  failed: T.backupFailed,
  refusal: (reason, error) => (reason === "unlock_failed" ? T.restoreWrong : errorText(error)),
  notWholeHours: A.notWholeHours,
  notWholeKeep: A.notWholeKeep,
  saved: A.saved,
  turnedOff: A.turnedOff,
  ran: (items, attachments) => A.ran(items, attachments),
  missingFiles: (count) => A.missingFiles(count),
  drillDone: A.drillDone,
};

const pickBackupFolder = (start: string | undefined) => pickFolder({ title: A.folder, directory: start });
const pickBackupFile = () => pickFile({ title: A.drillFile, filters: [{ name: T.backupFileType, extensions: [BACKUP_EXTENSION] }] });

/**
 * Automatic backups and the restore check. The engine makes every backup, reads it back, opens it with the vault's own
 * key and removes an older one; this panel only sets the folder and schedule, asks for a backup or a check, and shows
 * what the engine answers. The master password for a check is dropped as soon as the call returns.
 */
export default function BackupPanel() {
  const guard = useVaultGuard();
  const [state, panel] = useBackupPanel({ backup, guard, pickFolder: pickBackupFolder, pickFile: pickBackupFile, words: WORDS });
  const { status, folder, everyHours, keep, busy, notice, ran, drillPath, drillPassword, drillBusy, drillNotice, drillResult } = state;

  const kept = status ? backupForm(status) : undefined;
  const edited = kept !== undefined && (folder !== kept.folder || everyHours !== kept.everyHours || keep !== kept.keep);

  const rows = status?.configured ? [
    { label: A.folderLabel, value: <span className="rp-mono break-all" data-testid="backup-status-folder">{status.folder}</span> },
    { label: A.scheduleName, value: A.scheduleLabel(status.every_hours ?? 0) },
    { label: A.keepName, value: A.keepLabel(status.keep ?? 0) },
    { label: A.lastLabel, value: status.last_at ? <span data-testid="backup-status-last">{formatUnixDateTime(status.last_at)}</span> : <span className="rp-muted">{A.never}</span> },
    { label: A.lastDrillLabel, value: status.last_drill_at ? <span data-testid="backup-status-drill">{formatUnixDateTime(status.last_drill_at)}</span> : <span className="rp-muted">{A.never}</span> },
  ] : [];

  return (
    <>
      <SectionTitle>{A.title}</SectionTitle>
      <section className="rp-panel flex flex-col gap-4 p-5" data-testid="backup-panel" aria-label={A.title}>
        <p className="rp-muted m-0 text-sm">{A.body}</p>
        {notice ? <Notice tone={notice.tone} data-testid="backup-notice">{notice.text}</Notice> : null}

        {status ? (
          <div className="flex flex-col gap-3" data-testid="backup-status">
            <SectionTitle as="h3">{A.statusTitle}</SectionTitle>
            {status.configured ? (
              <>
                <DescriptionList dense items={rows} data-testid="backup-status-rows" />
                {status.due ? <Notice tone="info" data-testid="backup-due">{A.dueNow}</Notice> : null}
                {status.last_error ? (
                  <Notice tone="bad" data-testid="backup-last-error">
                    {A.lastFailed} {status.last_error}
                  </Notice>
                ) : null}
              </>
            ) : (
              <p className="m-0 text-sm" data-testid="backup-status-off">{A.off}</p>
            )}
          </div>
        ) : null}

        <FormStack>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <Field label={A.folder} note={A.folderNote}>{(f) => (<Input {...f} data-testid="backup-folder" className="rp-mono" autoComplete="off" spellCheck={false} value={folder} onChange={(e) => panel.setFolder(e.target.value)} />)}</Field>
            </div>
            <Button variant="secondary" data-testid="backup-folder-browse" disabled={busy} onClick={() => void panel.browseFolder()}>{A.browse}</Button>
          </div>
          <Field label={A.everyHours} note={A.everyHoursNote}>{(f) => (<Input {...f} data-testid="backup-every-hours" inputMode="numeric" autoComplete="off" value={everyHours} onChange={(e) => panel.setEveryHours(e.target.value)} />)}</Field>
          <Field label={A.keep} note={A.keepNote}>{(f) => (<Input {...f} data-testid="backup-keep" inputMode="numeric" autoComplete="off" value={keep} onChange={(e) => panel.setKeep(e.target.value)} />)}</Field>
        </FormStack>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" data-testid="backup-save" disabled={busy} onClick={() => void panel.save()}>{busy ? T.working : A.save}</Button>
          <Button variant="secondary" data-testid="backup-run" disabled={busy || edited || !status?.configured} onClick={() => void panel.runNow()}>{busy ? A.running : A.runNow}</Button>
        </div>
        {edited && status?.configured ? <p className="rp-muted m-0 text-sm" data-testid="backup-save-first">{A.saveFirst}</p> : null}
        {ran ? <p className="rp-muted m-0 text-sm" data-testid="backup-ran">{ran.file}</p> : null}

        <div className="flex flex-col gap-3 border-t pt-4" data-testid="backup-drill">
          <SectionTitle as="h3">{A.drillTitle}</SectionTitle>
          <p className="rp-muted m-0 text-sm">{A.drillBody}</p>
          {drillNotice ? <Notice tone={drillNotice.tone} data-testid="backup-drill-notice">{drillNotice.text}</Notice> : null}
          {drillResult ? <p className="m-0 text-sm" data-testid="backup-drill-result">{A.counts(drillResult.items, drillResult.attachments)}</p> : null}
          <FormStack>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <Field label={A.drillFile} note={A.drillFileNote}>{(f) => (<Input {...f} data-testid="backup-drill-path" className="rp-mono" autoComplete="off" spellCheck={false} value={drillPath} onChange={(e) => panel.setDrillPath(e.target.value)} />)}</Field>
              </div>
              <Button variant="secondary" data-testid="backup-drill-browse" disabled={drillBusy} onClick={() => void panel.browseDrill()}>{T.restoreBrowse}</Button>
            </div>
            <Field label={A.drillPassword}>{(f) => (<Input {...f} data-testid="backup-drill-password" type="password" autoComplete="off" value={drillPassword} onChange={(e) => panel.setDrillPassword(e.target.value)} />)}</Field>
          </FormStack>
          <div>
            <Button variant="primary" data-testid="backup-drill-run" disabled={drillBusy || !panel.drillReady()} onClick={() => void panel.drill()}>{drillBusy ? A.drillRunning : A.drillRun}</Button>
          </div>
        </div>
      </section>
    </>
  );
}
