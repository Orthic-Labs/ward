import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { createPrfUnlock, describeEnrollError, unlockViewSources } from "@rightkit/vault-web";
import { useUnlock } from "@rightkit/vault-ui";
import { enrollClient } from "../enroll/client";
import { PRF_UNLOCK_WIRED } from "../enroll/config";
import { E } from "../enroll/copy";
import { ENROLL_COPY, ENROLL_MESSAGES } from "../enroll/messages";
import { cloudflareSetup } from "../onboarding/cloudflare";
import { CLOUDFLARE_SETUP_WIRED } from "../onboarding/config";
import ConnectCloudflare from "../onboarding/ConnectCloudflare";
import Steps from "../onboarding/Steps";
import { COPY } from "./copy";
import RecoveryFinish from "./RecoveryFinish";
import { messageOf, useSession } from "./session";
import { AuthStage, IconShieldCheck } from "./WardChrome";

const T = COPY.unlock;

/**
 * Create (first run), or unlock. What is kept of the typed values, when the Secret Key is asked for, when passkey (PRF)
 * unlock is offered, and when the kit is dropped are the packages' (`createUnlock` over `unlockViewSources`, and
 * `createPrfUnlock`). Password + Secret Key remains visible whenever passkey unlock is unsupported, cancelled or stale.
 */
export default function UnlockScreen({ creating, onBack }: { creating: boolean; onBack?: () => void }) {
  const session = useSession();
  const { notice, resume, resumed } = session;
  const [sources] = useState(() => unlockViewSources(session, { creating, describe: messageOf }));
  const unlock = useUnlock(sources);
  const { password, confirm, secretKey, needKey, canSubmit, kit } = unlock;
  const [prfUnlock] = useState(() =>
    createPrfUnlock({
      client: enrollClient,
      session,
      wired: !creating && PRF_UNLOCK_WIRED,
      describe: describeEnrollError(ENROLL_COPY, messageOf),
      unsupportedMessage: E.prfUnsupported,
      staleMessage: ENROLL_MESSAGES.stale_prf,
    }),
  );
  const prf = useSyncExternalStore(prfUnlock.subscribe, prfUnlock.getState);
  useEffect(() => prfUnlock.watch(), [prfUnlock]);

  const [connectCloudflare, setConnectCloudflare] = useState(false);

  // A recovery begun before a restart is finished here, before the vault opens.
  if (resume) return <RecoveryFinish onSaved={resumed} />;
  if (connectCloudflare && CLOUDFLARE_SETUP_WIRED) {
    const done = () => {
      setConnectCloudflare(false);
      unlock.acknowledgeKit();
    };
    return <ConnectCloudflare setup={cloudflareSetup} onDone={done} onLater={done} />;
  }
  if (kit) {
    return (
      <AuthStage
        footer={
          <>
            <IconShieldCheck />
            <span>{COPY.web.sessionNote}</span>
          </>
        }
      >
        <div className="rp-stack" data-testid="emergency-kit">
          <Steps current="kit" />
          <div className="rp-auth-head">
            <h1>{T.kitTitle}</h1>
            <p className="rp-muted">{T.kitBody}</p>
          </div>
          <div className="rp-kit-box">
            <div className="rp-kit-row">
              <div className="rp-muted rp-small">{T.kitAccount}</div>
              <div className="rp-kit-value">{kit.account}</div>
            </div>
            <hr className="rp-divider" />
            <div className="rp-kit-row">
              <div className="rp-muted rp-small">{T.secretKey}</div>
              <div className="rp-kit-value" data-testid="secret-key">{kit.secret_key}</div>
            </div>
          </div>
          <button
            className="rp-btn rp-btn-full"
            data-variant="primary"
            data-testid="kit-done"
            onClick={() => (CLOUDFLARE_SETUP_WIRED ? setConnectCloudflare(true) : unlock.acknowledgeKit())}
          >
            {T.kitDone}
          </button>
        </div>
      </AuthStage>
    );
  }

  const error = unlock.error?.reason === "mismatch" ? T.mismatch : unlock.error?.reason === "wrong" ? T.wrong : unlock.error?.reason === "other" ? unlock.error.message : "";
  const submit = (e: FormEvent) => { e.preventDefault(); void unlock.submit(creating); };

  return (
    <AuthStage
      footer={
        <>
          <IconShieldCheck />
          <span>{COPY.web.sessionNote}</span>
        </>
      }
    >
      <form className="rp-stack" data-testid="unlock-view" onSubmit={submit}>
        {creating ? <Steps current="password" /> : null}
        <div className="rp-auth-head">
          <h1>{creating ? COPY.web.enrollTitle : T.unlockTitle}</h1>
          <p className="rp-muted">{creating ? `${COPY.web.enrollBody} ${T.createBody}` : T.unlockBody}</p>
        </div>
        {notice ? <p className="rp-notice" role="status">{notice}</p> : null}
        {prf.available ? (
          <div className="rp-panel rp-stack-sm" data-testid="unlock-prf-panel">
            <button className="rp-btn rp-btn-full" data-variant="primary" type="button" data-testid="unlock-prf" disabled={prf.busy} onClick={() => void prfUnlock.unlock()}>
              {prf.busy ? E.prfUnlocking : E.prfUnlock}
            </button>
            <p className="rp-muted rp-small">{E.prfFallbackNote}</p>
          </div>
        ) : null}
        {prf.error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="unlock-prf-error">{prf.error}</p> : null}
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
            <span className="rp-faint rp-small">{T.secretKeyNote}</span>
          </label>
        ) : null}
        {error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="unlock-error">{error}</p> : null}
        <div className="rp-row-plain">
          <button className="rp-btn rp-grow" data-variant="primary" type="submit" data-testid="unlock-submit" disabled={!canSubmit}>{creating ? T.create : T.unlock}</button>
          {onBack ? <button className="rp-btn" data-variant="ghost" type="button" onClick={onBack}>{E.back}</button> : null}
        </div>
        {creating ? <p className="rp-faint rp-small">{COPY.web.recoverHint}</p> : null}
        <p className="rp-faint rp-small">{T.review}</p>
      </form>
    </AuthStage>
  );
}
