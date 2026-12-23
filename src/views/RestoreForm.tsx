import { Button, Field, FormStack, Input, Notice } from "@rightkit/react-shell/react";
import { useRestore, type RecoveryWords } from "@rightkit/vault-ui";
import { recovery } from "../lib/clients";
import { pickFile } from "../lib/files";
import { recoveryCopy } from "../copy/recovery";
import { errorText } from "../lib/session";

const T = recoveryCopy;

/** What the person sees for a refusal of a restore. The engine's own text is shown for anything else. */
const WORDS: RecoveryWords = {
  failed: T.failed,
  refusal: (reason, error) => {
    if (reason === "unlock_failed") return T.restoreWrong;
    if (reason === "vault_exists") return T.restoreExists;
    return errorText(error);
  },
};

const pickBackup = () => pickFile({ title: T.restoreTitle, filters: [{ name: T.backupFileType, extensions: ["rkbackup"] }] });

/**
 * Restore a backup file into an empty vault slot. The engine opens the backup in memory with the password and Secret
 * Key first and writes nothing unless they open it. A restore turns sync off and gives this device a new identity, and
 * the notice says so. The password and Secret Key are dropped here as soon as the call returns, whatever it answers.
 */
export default function RestoreForm({ onRestored }: { onRestored?: () => void }) {
  const [{ path, password, secretKey, busy, notice, done }, restore] = useRestore({ recovery, pickPath: pickBackup, words: WORDS, onRestored });

  return (
    <section className="rp-panel flex flex-col gap-4 p-5" data-testid="restore-form" aria-label={T.restoreTitle}>
      <p className="rp-muted m-0 text-sm">{T.restoreBody}</p>
      {notice ? <Notice tone="bad" data-testid="restore-notice">{notice}</Notice> : null}
      {done ? (
        <Notice tone="info" data-testid="restore-done">
          {T.restoreDone}{done.movedOldState ? ` ${T.restoreOldState}` : ""}
        </Notice>
      ) : null}
      <FormStack>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <Field label={T.restorePath} note={T.restorePathNote}>{(f) => (<Input {...f} data-testid="restore-path" className="rp-mono" autoComplete="off" spellCheck={false} value={path} onChange={(e) => restore.setPath(e.target.value)} />)}</Field>
          </div>
          <Button variant="secondary" data-testid="restore-browse" disabled={busy} onClick={() => void restore.browse()}>{T.restoreBrowse}</Button>
        </div>
        <Field label={T.restorePassword}>{(f) => (<Input {...f} data-testid="restore-password" type="password" autoComplete="off" value={password} onChange={(e) => restore.setPassword(e.target.value)} />)}</Field>
        <Field label={T.restoreSecretKey}>{(f) => (<Input {...f} data-testid="restore-secret-key" className="rp-mono" autoComplete="off" spellCheck={false} value={secretKey} onChange={(e) => restore.setSecretKey(e.target.value)} />)}</Field>
      </FormStack>
      <div className="flex items-center gap-3">
        <Button variant="primary" data-testid="restore-run" disabled={busy || !restore.ready()} onClick={() => void restore.run()}>{busy ? T.restoreBusy : T.restoreRun}</Button>
      </div>
    </section>
  );
}
