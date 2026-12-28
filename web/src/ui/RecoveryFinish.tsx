import { useEffect, useState, useSyncExternalStore } from "react";
import { createRecoveryFinishing } from "@rightkit/vault-web";
import { VAULT_WEB_COPY } from "../copy/vault-web";
import { messageOf, useSession } from "./session";
import { AuthStage } from "./WardChrome";

const T = VAULT_WEB_COPY.recovery;

/**
 * Finishes a recovery the unlocked vault holds. The package repeats `recovery.finish` (bounded), stops at missing keys,
 * holds the new code until the person says it is saved, and only then calls `recovery.saved`. The worker returns the same
 * code on every call until then, so this also resumes a recovery begun before a restart.
 */
export default function RecoveryFinish({ onSaved }: { onSaved: () => void }) {
  const session = useSession();
  const [finishing] = useState(() =>
    createRecoveryFinishing({ session, describe: messageOf, exhaustedMessage: T.finishing, onSaved }),
  );
  const { stage, busy, error, missingKeys, newCode } = useSyncExternalStore(finishing.subscribe, finishing.getState);

  useEffect(() => { void finishing.start(); }, [finishing]);

  const retry = () => void finishing.retry();
  const continueWithMissing = () => void finishing.continueWithMissing();
  const saved = () => void finishing.saved();

  const err = error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="recover-error">{error}</p> : null;

  if (stage === "working") {
    return (
      <AuthStage>
        <div className="rp-stack" data-testid="recover-finishing">
          {busy ? <p className="rp-muted" role="status">{T.finishing}</p> : null}
          {err}
          {busy ? null : (
            <button className="rp-btn rp-btn-full" data-variant="primary" type="button" data-testid="recover-finish-retry" onClick={retry}>{T.finishRetry}</button>
          )}
        </div>
      </AuthStage>
    );
  }

  if (stage === "missing") {
    return (
      <AuthStage>
        <div className="rp-stack" data-testid="recover-missing">
          <div className="rp-auth-head">
            <h1>{T.missingTitle}</h1>
            <p className="rp-muted">{T.missingBody}</p>
          </div>
          <p className="rp-muted" data-testid="recover-missing-count">{missingKeys}</p>
          {err}
          <div className="rp-row-plain">
            <button className="rp-btn rp-grow" data-variant="primary" type="button" data-testid="recover-missing-retry" disabled={busy} onClick={retry}>{T.missingSync}</button>
            <button className="rp-btn" data-variant="danger" type="button" data-testid="recover-missing-continue" disabled={busy} onClick={continueWithMissing}>{T.missingContinue}</button>
          </div>
        </div>
      </AuthStage>
    );
  }

  return (
    <AuthStage>
      <div className="rp-stack" data-testid="recover-newcode">
        <div className="rp-auth-head">
          <h1>{T.newCodeTitle}</h1>
          <p className="rp-muted">{T.newCodeBody}</p>
        </div>
        <div className="rp-kit-box">
          <div className="rp-kit-value" data-testid="recover-new-code">{newCode}</div>
        </div>
        {err}
        <button className="rp-btn rp-btn-full" data-variant="primary" type="button" data-testid="recover-saved" disabled={busy || newCode === ""} onClick={saved}>{T.saved}</button>
      </div>
    </AuthStage>
  );
}
