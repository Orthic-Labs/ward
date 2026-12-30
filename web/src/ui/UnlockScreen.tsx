import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { createPrfUnlock } from "@rightkit/vault-web";
import { enrollClient } from "../enroll/client";
import { ENROLL_MESSAGES } from "../enroll/messages";
import { COPY } from "./copy";
import { messageOf, useSession } from "./session";
import { AuthStage, IconShieldCheck } from "./WardChrome";

const T = COPY.unlock;
const W = COPY.web;

/** Open the vault this browser holds. Supports master password or enrolled passkey (WebAuthn PRF), plus recovery. */
export default function UnlockScreen({ onRecover }: { onRecover?: () => void }) {
  const { notice, unlock, unlockPrf } = useSession();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [prf] = useState(() =>
    createPrfUnlock({
      client: enrollClient,
      session: { unlockPrf },
      wired: true,
      describe: messageOf,
      unsupportedMessage: ENROLL_MESSAGES.unsupported,
      staleMessage: ENROLL_MESSAGES.stale_prf,
    }),
  );
  const prfState = useSyncExternalStore(prf.subscribe, prf.getState);
  useEffect(() => prf.watch(), [prf]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const typed = password;
    setPassword("");
    setBusy(true);
    setError("");
    try {
      await unlock(typed);
    } catch (refused) {
      setError(messageOf(refused));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthStage footer={<><IconShieldCheck /><span>{W.sessionNote}</span></>}>
      <form className="rp-stack" data-testid="unlock-view" onSubmit={(e) => void submit(e)}>
        <div className="rp-auth-head">
          <h1>{T.unlockTitle}</h1>
          <p className="rp-muted">{T.unlockBody}</p>
        </div>
        {notice ? <p className="rp-notice" role="status">{notice}</p> : null}
        {prfState.available ? (
          <div className="rp-stack">
            <button
              className="rp-btn rp-btn-full"
              data-variant="primary"
              type="button"
              data-testid="unlock-passkey"
              disabled={busy || prfState.busy}
              onClick={() => void prf.unlock()}
            >
              {prfState.busy ? W.passkeyUnlocking : W.passkeyUnlock}
            </button>
            {prfState.error ? <p className="rp-notice" data-tone="bad" role="alert">{prfState.error}</p> : null}
          </div>
        ) : null}
        <label className="rp-field">{T.password}
          <input data-testid="unlock-password" type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="unlock-error">{error}</p> : null}
        <button className="rp-btn rp-btn-full" data-variant="primary" type="submit" data-testid="unlock-submit" disabled={busy || prfState.busy || password === ""}>{T.unlock}</button>
        {onRecover ? (
          <p className="rp-faint rp-small">
            {W.forgotMaster}{" "}
            <button className="rp-link" type="button" data-testid="unlock-recover" onClick={onRecover}>
              {W.recoverVault}
            </button>
          </p>
        ) : null}
        <p className="rp-faint rp-small">{T.review}</p>
      </form>
    </AuthStage>
  );
}
