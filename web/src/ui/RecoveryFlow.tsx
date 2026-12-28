import { useState, useSyncExternalStore, type FormEvent } from "react";
import { createRecovery, describeEnrollError } from "@rightkit/vault-web";
import { enrollClient } from "../enroll/client";
import { ENROLL_COPY } from "../enroll/messages";
import { VAULT_WEB_COPY } from "../copy/vault-web";
import RecoveryFinish from "./RecoveryFinish";
import { messageOf, useSession } from "./session";
import { AuthStage } from "./WardChrome";

const T = VAULT_WEB_COPY.recovery;

/**
 * Recovery into a browser that holds no vault. The enroll worker signs in with the code and fetches the recovery bundle
 * and sends the new device entry; the vault worker does the cryptography and every local write. The stages, their order
 * and when the code and the Secret Key are dropped are the package's (`createRecovery`).
 */
export default function RecoveryFlow({ onBack }: { onBack: () => void }) {
  const session = useSession();
  const [recovery] = useState(() =>
    createRecovery({
      session,
      client: enrollClient,
      // This flow calls both workers, and each has its own wording.
      describe: describeEnrollError(ENROLL_COPY, messageOf),
    }),
  );
  const { stage, fields, ready, busy, error } = useSyncExternalStore(recovery.subscribe, recovery.getState);
  const { account, code, anchor, generation, password, secretKey } = fields;

  const submit = (step: () => Promise<void>) => (e: FormEvent) => { e.preventDefault(); void step(); };
  const signIn = submit(recovery.signIn);
  const verify = submit(recovery.verify);
  const prepare = submit(recovery.prepare);
  const cancel = () => { recovery.leave(); onBack(); };

  const err = error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="recover-error">{error}</p> : null;

  if (stage === "signin") {
    return (
      <AuthStage>
        <form className="rp-stack" onSubmit={signIn} data-testid="recover-signin">
          <div className="rp-auth-head">
            <h1>{T.signinTitle}</h1>
            <p className="rp-muted">{T.body}</p>
          </div>
          <label className="rp-field">{T.accountLabel}
            <input data-testid="recover-account" className="rp-mono" autoComplete="off" spellCheck={false} autoFocus value={account} onChange={(e) => recovery.set("account", e.target.value)} />
          </label>
          <label className="rp-field">{T.codeLabel}
            <input data-testid="recover-code" className="rp-mono" autoComplete="off" spellCheck={false} type="password" value={code} onChange={(e) => recovery.set("code", e.target.value)} />
          </label>
          {err}
          <div className="rp-row-plain">
            <button className="rp-btn rp-grow" data-variant="primary" type="submit" data-testid="recover-signin-submit" disabled={busy || !ready}>{T.signIn}</button>
            <button className="rp-btn" data-variant="ghost" type="button" onClick={cancel}>{T.cancel}</button>
          </div>
        </form>
      </AuthStage>
    );
  }

  if (stage === "verify") {
    return (
      <AuthStage>
        <form className="rp-stack" onSubmit={verify} data-testid="recover-verify">
          <h1>{T.verifyTitle}</h1>
          <label className="rp-field">{T.anchorLabel}
            <input data-testid="recover-anchor" className="rp-mono" autoComplete="off" spellCheck={false} autoFocus value={anchor} onChange={(e) => recovery.set("anchor", e.target.value)} />
          </label>
          <label className="rp-field">{T.generationLabel}
            <input data-testid="recover-generation" inputMode="numeric" autoComplete="off" value={generation} onChange={(e) => recovery.set("generation", e.target.value)} />
          </label>
          {err}
          <div className="rp-row-plain">
            <button className="rp-btn rp-grow" data-variant="primary" type="submit" data-testid="recover-verify-submit" disabled={busy || !ready}>{T.verify}</button>
            <button className="rp-btn" data-variant="ghost" type="button" onClick={cancel}>{T.cancel}</button>
          </div>
        </form>
      </AuthStage>
    );
  }

  if (stage === "unlock") {
    return (
      <AuthStage>
        <form className="rp-stack" onSubmit={prepare} data-testid="recover-unlock">
          <h1>{T.unlockTitle}</h1>
          <label className="rp-field">{T.passwordLabel}
            <input data-testid="recover-password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => recovery.set("password", e.target.value)} />
          </label>
          <label className="rp-field">{T.kitLabel}
            <input data-testid="recover-secret-key" className="rp-mono" autoComplete="off" spellCheck={false} value={secretKey} onChange={(e) => recovery.set("secretKey", e.target.value)} />
          </label>
          {busy ? <p className="rp-muted" role="status">{T.sending}</p> : null}
          {err}
          <button className="rp-btn rp-btn-full" data-variant="primary" type="submit" data-testid="recover-prepare" disabled={busy || !ready}>{T.prepare}</button>
        </form>
      </AuthStage>
    );
  }

  return <RecoveryFinish onSaved={recovery.finished} />;
}
