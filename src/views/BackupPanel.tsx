import { useCallback, useEffect, useState } from "react";
import { Button, DescriptionList, Field, FormStack, Input, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { recoveryCopy } from "../copy/recovery";
import { EngineError } from "../lib/engine";
import { pickFile, pickFolder } from "../lib/files";
import { backup, type BackupCounts, type BackupRun, type BackupStatus } from "../lib/recovery";
import { useVaultGuard } from "../lib/session";

const T = recoveryCopy;
const A = recoveryCopy.backupAuto;

type Note = { tone: "info" | "warn" | "bad"; text: string };

const stamp = (unix: number) => new Date(unix * 1000).toLocaleString();

/** A whole number typed in a form field. Empty means the engine's usual value. Anything else is refused here. */
function wholeOrEmpty(text: string): number | null | "bad" {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d+$/.test(t)) return "bad";
  return Number(t);
}

/**
 * Automatic backups and the restore check. The engine makes every backup, reads it back, opens it with the vault's own
 * key and removes an older one; this panel only sets the folder and schedule, asks for a backup or a check, and shows
 * what the engine answers. The master password and Secret Key for a check are dropped as soon as the call returns.
 */
export default function BackupPanel() {
  const guard = useVaultGuard();
  const [status, setStatus] = useState<BackupStatus | undefined>();
  const [folder, setFolder] = useState("");
  const [everyHours, setEveryHours] = useState("");
  const [keep, setKeep] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Note | undefined>();
  const [ran, setRan] = useState<BackupRun | undefined>();

  const [drillPath, setDrillPath] = useState("");
  const [drillPassword, setDrillPassword] = useState("");
  const [drillSecret, setDrillSecret] = useState("");
  const [drillBusy, setDrillBusy] = useState(false);
  const [drillNotice, setDrillNotice] = useState<Note | undefined>();
  const [drillResult, setDrillResult] = useState<BackupCounts | undefined>();

  /** Reads the status. `fill` also copies the saved settings into the form. */
  const load = useCallback(async (fill: boolean) => {
    const next = await guard(() => backup.status(), (m) => setNotice({ tone: "bad", text: m || T.failed }));
    if (!next) return;
    setStatus(next);
    if (fill) {
      setFolder(next.folder ?? "");
      setEveryHours(next.every_hours === null ? "" : String(next.every_hours));
      setKeep(next.keep === null ? "" : String(next.keep));
    }
  }, [guard]);

  useEffect(() => { void load(true); }, [load]);

  const save = async () => {
    setNotice(undefined);
    const hours = wholeOrEmpty(everyHours);
    if (hours === "bad") { setNotice({ tone: "bad", text: A.notWholeHours }); return; }
    const kept = wholeOrEmpty(keep);
    if (kept === "bad") { setNotice({ tone: "bad", text: A.notWholeKeep }); return; }
    setBusy(true);
    const next = await guard(() => backup.configure(folder.trim(), hours, kept), (m) => setNotice({ tone: "bad", text: m || T.failed }));
    setBusy(false);
    if (!next) return;
    setStatus(next);
    setFolder(next.folder ?? "");
    setEveryHours(next.every_hours === null ? "" : String(next.every_hours));
    setKeep(next.keep === null ? "" : String(next.keep));
    setNotice({ tone: "info", text: next.configured ? A.saved : A.turnedOff });
  };

  const browseFolder = async () => {
    setNotice(undefined);
    try {
      const picked = await pickFolder({ title: A.folder, directory: folder.trim() || undefined });
      if (picked) setFolder(picked);
    } catch (e) {
      setNotice({ tone: "bad", text: e instanceof Error && e.message ? e.message : T.failed });
    }
  };

  const runNow = async () => {
    setBusy(true); setNotice(undefined); setRan(undefined);
    const made = await guard(() => backup.run(), (m) => setNotice({ tone: "bad", text: m || T.failed }));
    setBusy(false);
    if (made) {
      setRan(made);
      setNotice(made.attachments_missing > 0
        ? { tone: "warn", text: `${A.ran(made.items, made.attachments)} ${A.missingFiles(made.attachments_missing)}` }
        : { tone: "info", text: A.ran(made.items, made.attachments) });
    }
    await load(false);
  };

  const browseDrill = async () => {
    setDrillNotice(undefined);
    try {
      const picked = await pickFile({ title: A.drillFile, filters: [{ name: T.backupFileType, extensions: ["rkbackup"] }] });
      if (picked) setDrillPath(picked);
    } catch (e) {
      setDrillNotice({ tone: "bad", text: e instanceof Error && e.message ? e.message : T.failed });
    }
  };

  const runDrill = async () => {
    setDrillBusy(true); setDrillNotice(undefined); setDrillResult(undefined);
    let refused = "";
    const counts = await guard(
      async () => {
        try {
          return await backup.drill(drillPath.trim(), drillPassword, drillSecret.trim());
        } catch (e) {
          refused = e instanceof EngineError && e.code === "unlock_failed" ? T.restoreWrong : e instanceof Error ? e.message : "";
          throw e;
        }
      },
      () => setDrillNotice({ tone: "bad", text: refused || T.failed }),
    );
    setDrillPassword(""); setDrillSecret("");
    setDrillBusy(false);
    if (counts) {
      setDrillResult(counts);
      setDrillNotice(counts.attachments_missing > 0
        ? { tone: "warn", text: `${A.drillDone} ${A.counts(counts.items, counts.attachments)} ${A.missingFiles(counts.attachments_missing)}` }
        : { tone: "info", text: `${A.drillDone} ${A.counts(counts.items, counts.attachments)}` });
    }
    await load(false);
  };

  const rows = status?.configured ? [
    { label: A.folderLabel, value: <span className="rp-mono break-all" data-testid="backup-status-folder">{status.folder}</span> },
    { label: A.scheduleName, value: A.scheduleLabel(status.every_hours ?? 0) },
    { label: A.keepName, value: A.keepLabel(status.keep ?? 0) },
    { label: A.lastLabel, value: status.last_at ? <span data-testid="backup-status-last">{stamp(status.last_at)}</span> : <span className="rp-muted">{A.never}</span> },
    { label: A.lastDrillLabel, value: status.last_drill_at ? <span data-testid="backup-status-drill">{stamp(status.last_drill_at)}</span> : <span className="rp-muted">{A.never}</span> },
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
              <Field label={A.folder} note={A.folderNote}>{(f) => (<Input {...f} data-testid="backup-folder" className="rp-mono" autoComplete="off" spellCheck={false} value={folder} onChange={(e) => setFolder(e.target.value)} />)}</Field>
            </div>
            <Button variant="secondary" data-testid="backup-folder-browse" disabled={busy} onClick={() => void browseFolder()}>{A.browse}</Button>
          </div>
          <Field label={A.everyHours} note={A.everyHoursNote}>{(f) => (<Input {...f} data-testid="backup-every-hours" inputMode="numeric" autoComplete="off" value={everyHours} onChange={(e) => setEveryHours(e.target.value)} />)}</Field>
          <Field label={A.keep} note={A.keepNote}>{(f) => (<Input {...f} data-testid="backup-keep" inputMode="numeric" autoComplete="off" value={keep} onChange={(e) => setKeep(e.target.value)} />)}</Field>
        </FormStack>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" data-testid="backup-save" disabled={busy} onClick={() => void save()}>{busy ? T.working : A.save}</Button>
          <Button variant="secondary" data-testid="backup-run" disabled={busy || !status?.configured} onClick={() => void runNow()}>{busy ? A.running : A.runNow}</Button>
        </div>
        {ran ? <p className="rp-muted m-0 text-sm" data-testid="backup-ran">{ran.file}</p> : null}

        <div className="flex flex-col gap-3 border-t pt-4" data-testid="backup-drill">
          <SectionTitle as="h3">{A.drillTitle}</SectionTitle>
          <p className="rp-muted m-0 text-sm">{A.drillBody}</p>
          {drillNotice ? <Notice tone={drillNotice.tone} data-testid="backup-drill-notice">{drillNotice.text}</Notice> : null}
          {drillResult ? <p className="m-0 text-sm" data-testid="backup-drill-result">{A.counts(drillResult.items, drillResult.attachments)}</p> : null}
          <FormStack>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <Field label={A.drillFile} note={A.drillFileNote}>{(f) => (<Input {...f} data-testid="backup-drill-path" className="rp-mono" autoComplete="off" spellCheck={false} value={drillPath} onChange={(e) => setDrillPath(e.target.value)} />)}</Field>
              </div>
              <Button variant="secondary" data-testid="backup-drill-browse" disabled={drillBusy} onClick={() => void browseDrill()}>{T.restoreBrowse}</Button>
            </div>
            <Field label={A.drillPassword}>{(f) => (<Input {...f} data-testid="backup-drill-password" type="password" autoComplete="off" value={drillPassword} onChange={(e) => setDrillPassword(e.target.value)} />)}</Field>
            <Field label={A.drillSecretKey}>{(f) => (<Input {...f} data-testid="backup-drill-secret-key" className="rp-mono" autoComplete="off" spellCheck={false} value={drillSecret} onChange={(e) => setDrillSecret(e.target.value)} />)}</Field>
          </FormStack>
          <div>
            <Button variant="primary" data-testid="backup-drill-run" disabled={drillBusy || drillPath.trim() === "" || drillPassword === "" || drillSecret.trim() === ""} onClick={() => void runDrill()}>{drillBusy ? A.drillRunning : A.drillRun}</Button>
          </div>
        </div>
      </section>
    </>
  );
}
