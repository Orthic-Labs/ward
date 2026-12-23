import { useState, type FormEvent } from "react";
import { unlockViewSources } from "@rightkit/vault-web";
import { useUnlock } from "@rightkit/vault-ui";
import { COPY } from "./copy";
import RecoveryFinish from "./RecoveryFinish";
import { messageOf, useSession } from "./session";

const T = COPY.unlock;

/**
 * Create (first run), or unlock. What is kept of the typed values, when the Secret Key is asked for and when the kit is
 * dropped are the packages' (`createUnlock` over `unlockViewSources`).
 */
export default function UnlockScreen({ creating }: { creating: boolean }) {
  const session = useSession();
  const { notice, resume, resumed } = session;
  const [sources] = useState(() => unlockViewSources(session, { creating, describe: messageOf }));
  const unlock = useUnlock(sources);
  const { password, confirm, secretKey, needKey, busy, kit } = unlock;

  // A recovery begun before a restart is finished here, before the vault opens.
  if (resume) return <RecoveryFinish onSaved={resumed} />;
  if (kit) {
    return (
      <main className="rp-center" data-testid="emergency-kit">
        <h1>{T.kitTitle}</h1>
        <p className="rp-muted">{T.kitBody}</p>
        <div className="rp-panel rp-stack">
          <div><div className="rp-muted rp-small">{T.kitAccount}</div><div className="rp-mono">{kit.account}</div></div>
          <div><div className="rp-muted rp-small">{T.secretKey}</div><div className="rp-mono rp-break" data-testid="secret-key">{kit.secret_key}</div></div>
        </div>
        <div><button className="rp-btn" data-variant="primary" data-testid="kit-done" onClick={unlock.acknowledgeKit}>{T.kitDone}</button></div>
      </main>
    );
  }

  const error = unlock.error?.reason === "mismatch" ? T.mismatch : unlock.error?.reason === "wrong" ? T.wrong : unlock.error?.reason === "other" ? unlock.error.message : "";
  const submit = (e: FormEvent) => { e.preventDefault(); void unlock.submit(creating); };

  return (
    <main className="rp-center">
      <form className="rp-stack" data-testid="unlock-view" onSubmit={submit}>
        <h1>{creating ? COPY.web.enrollTitle : T.unlockTitle}</h1>
        <p className="rp-muted">{creating ? `${COPY.web.enrollBody} ${T.createBody}` : T.unlockBody}</p>
        {notice ? <p className="rp-notice" role="status">{notice}</p> : null}
        <label className="rp-field">{T.password}
          <input data-testid="unlock-password" type="password" autoFocus autoComplete={creating ? "new-password" : "current-password"} value={password} onChange={(e) => unlock.setPassword(e.target.value)} />
        </label>
        {creating ? (
          <label className="rp-field">{T.confirm}
            <input data-testid="unlock-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => unlock.setConfirm(e.target.value)} />
          </label>
        ) : null}
        {needKey ? (
          <label className="rp-field">{T.secretKey}
            <input data-testid="unlock-secret-key" className="rp-mono" autoComplete="off" spellCheck={false} value={secretKey} onChange={(e) => unlock.setSecretKey(e.target.value)} />
            <span className="rp-muted rp-small">{T.secretKeyNote}</span>
          </label>
        ) : null}
        {error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="unlock-error">{error}</p> : null}
        <div><button className="rp-btn" data-variant="primary" type="submit" data-testid="unlock-submit" disabled={busy || password.length === 0}>{creating ? T.create : T.unlock}</button></div>
        <p className="rp-faint rp-small">{COPY.web.sessionNote}</p>
        {creating ? <p className="rp-faint rp-small">{COPY.web.recoverHint}</p> : null}
        <p className="rp-faint rp-small">{T.review}</p>
      </form>
    </main>
  );
}
