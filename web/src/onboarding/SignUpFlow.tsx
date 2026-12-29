import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { COPY } from "../ui/copy";
import { messageOf, useSession } from "../ui/session";
import { AuthStage, IconShieldCheck } from "../ui/WardChrome";
import { openCloudflareOAuthPopup } from "./cf-popup-bridge";
import { cloudflareSetup, registerOriginPinHandler, registerOwnershipVerifier } from "./cloudflare";
import { CLOUDFLARE_SETUP_WIRED } from "./config";
import ConnectCloudflare from "./ConnectCloudflare";
import { O } from "./copy";
import {
  acknowledgeKitAndContinue,
  completePopupProvision,
  continueWithoutSync,
  failPopupProvision,
  initialSignUpFlowState,
  provisionExistingVault,
  startProvisionRetry,
  submitEnrollment,
  type SetupFlowDeps,
  type SetupFlowState,
} from "./setup-flow-logic";
import Steps from "./Steps";

const T = COPY.unlock;
const C = O.cloudflare;

/**
 * In-page sign-up and "Turn on sync" flow running on `/` (strict vault CSP, no `dash.cloudflare.com`):
 * 1. New vault: Master password (`enroll`) -> Emergency Kit (Secret Key shown immediately; user MUST click
 *    "I have saved it") -> optional Cloudflare step (Token path runs directly via same-origin relay; OAuth
 *    path runs in an isolated `/setup/` popup so `/` never widens its CSP and never reloads) -> `sync_done`
 *    (shows Sign-in address) -> opens the unlocked vault directly on `/` with `session.opened(account)`.
 * 2. Existing unlocked vault ("Turn on sync"): runs Step 3 directly and returns to the unlocked vault.
 */
export default function SignUpFlow({
  existingVault = false,
  onBack,
  onDone,
}: {
  existingVault?: boolean;
  onBack?: () => void;
  onDone?: () => void;
}) {
  const session = useSession();
  const [flow, setFlow] = useState<SetupFlowState>(() => initialSignUpFlowState(CLOUDFLARE_SETUP_WIRED, existingVault));
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [oauthWaiting, setOauthWaiting] = useState(false);
  const [oauthError, setOauthError] = useState("");
  const popupRef = useRef<{ readonly cancel: () => void } | null>(null);
  const provisionRunning = useRef(false);

  useEffect(() => {
    registerOriginPinHandler(async (origin) => {
      await session.call("sync.set_origin", { origin });
    });
    registerOwnershipVerifier(async (origin) => {
      const res = await session.call("sync.verify_ownership", { origin });
      return res.verified;
    });
  }, [session]);

  useEffect(() => {
    return () => {
      popupRef.current?.cancel();
      popupRef.current = null;
    };
  }, []);

  const finishIntoVault = useCallback(
    (account: string | undefined) => {
      popupRef.current?.cancel();
      popupRef.current = null;
      cloudflareSetup.reset();
      if (existingVault) {
        onDone?.();
      } else {
        session.opened(account);
      }
    },
    [existingVault, onDone, session],
  );

  const makeDeps = useCallback((): SetupFlowDeps => ({
    enroll: (pw) => session.call("enroll", { password: pw }),
    prepareOwnerClaim: () => session.call("sync.prepare_owner_claim", {}),
    provisionAndClaim: (claim) => cloudflareSetup.provisionAndClaim(claim),
    resetCloudflare: () => cloudflareSetup.reset(),
    isCloudflareWired: () => CLOUDFLARE_SETUP_WIRED,
    isCloudflareConnected: () => cloudflareSetup.getState().step === "connected",
    isTokenPath: () => cloudflareSetup.getState().authMethod === "token",
    formatError: (err) => (err instanceof Error ? err.message : messageOf(err)),
  }), [session]);

  // Runs when the Token path finishes verifying/selecting an account inside ConnectCloudflare.
  const onTokenConnected = useCallback(() => {
    if (provisionRunning.current) return;
    provisionRunning.current = true;
    setBusy(true);
    void provisionExistingVault({ ...flow, skippedCloudflare: false, error: "" }, makeDeps(), setFlow).finally(() => {
      setBusy(false);
      provisionRunning.current = false;
    });
  }, [flow, makeDeps]);

  // Launches the isolated `/setup/` popup for Cloudflare OAuth so `/` never adds dash.cloudflare.com to its CSP
  // and never reloads or loses the unlocked vault worker.
  const onStartOAuthPopup = useCallback(() => {
    popupRef.current?.cancel();
    setOauthError("");
    const handle = openCloudflareOAuthPopup({
      prepareOwnerClaim: () => session.call("sync.prepare_owner_claim", {}),
      pinOrigin: async (origin) => {
        await session.call("sync.set_origin", { origin });
      },
      verifyOwnership: async (origin) => {
        const res = await session.call("sync.verify_ownership", { origin });
        return res.verified;
      },
      onDone: (signInAddress) => {
        popupRef.current = null;
        setOauthWaiting(false);
        setOauthError("");
        setFlow((cur) => completePopupProvision(cur, signInAddress));
      },
      onError: (message) => {
        popupRef.current = null;
        setOauthWaiting(false);
        setOauthError("");
        setFlow((cur) => failPopupProvision(cur, message));
      },
      onCancelled: () => {
        popupRef.current = null;
        setOauthWaiting(false);
      },
    });
    if (!handle) {
      setOauthWaiting(false);
      setOauthError(C.popupBlocked);
      return;
    }
    popupRef.current = handle;
    setOauthWaiting(true);
  }, [session]);

  const onCloudflareLater = useCallback(() => {
    popupRef.current?.cancel();
    popupRef.current = null;
    setOauthWaiting(false);
    setOauthError("");
    const next = continueWithoutSync(flow, () => cloudflareSetup.reset());
    setFlow(next);
    finishIntoVault(next.account);
  }, [finishIntoVault, flow]);

  if (flow.phase === "kit" && flow.kit) {
    const onConfirmSaved = () => {
      const next = acknowledgeKitAndContinue(flow, CLOUDFLARE_SETUP_WIRED);
      setFlow(next);
      if (next.phase === "open_vault") {
        finishIntoVault(next.account);
      }
    };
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
              <div className="rp-kit-value">{flow.kit.account}</div>
            </div>
            <hr className="rp-divider" />
            <div className="rp-kit-row">
              <div className="rp-muted rp-small">{T.secretKey}</div>
              <div className="rp-kit-value" data-testid="secret-key">{flow.kit.secretKey}</div>
            </div>
          </div>
          {CLOUDFLARE_SETUP_WIRED ? <p className="rp-muted rp-small">{C.kitNextCloudflare}</p> : null}
          <button
            className="rp-btn rp-btn-full"
            data-variant="primary"
            data-testid="kit-done"
            onClick={onConfirmSaved}
          >
            {T.kitDone}
          </button>
        </div>
      </AuthStage>
    );
  }

  if ((flow.phase === "cloudflare" || flow.phase === "reconnect_cloudflare") && CLOUDFLARE_SETUP_WIRED) {
    return (
      <ConnectCloudflare
        setup={cloudflareSetup}
        onConnected={onTokenConnected}
        onLater={onCloudflareLater}
        onStartOAuth={onStartOAuthPopup}
        externalBusy={oauthWaiting}
        externalError={oauthError}
        showSteps={!existingVault}
      />
    );
  }

  if (flow.phase === "provisioning") {
    return (
      <AuthStage
        footer={
          <>
            <IconShieldCheck />
            <span>{C.sealed}</span>
          </>
        }
      >
        <div className="rp-stack" data-testid="setup-provisioning">
          {!existingVault ? <Steps current="cloudflare" /> : null}
          <div className="rp-auth-head">
            <h1>{C.creating}</h1>
            <p className="rp-muted">{C.sealed}</p>
          </div>
          <p className="rp-notice" role="status">{C.creating}</p>
        </div>
      </AuthStage>
    );
  }

  if (flow.phase === "provision_failed") {
    return (
      <AuthStage
        footer={
          <>
            <IconShieldCheck />
            <span>{COPY.web.sessionNote}</span>
          </>
        }
      >
        <div className="rp-stack" data-testid="setup-provision-failed">
          {!existingVault ? <Steps current="cloudflare" /> : null}
          <div className="rp-auth-head">
            <h1>{C.provisionFailedTitle}</h1>
            <p className="rp-muted">{C.provisionFailedBody}</p>
          </div>
          {flow.error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="provision-error">{flow.error}</p> : null}
          <div className="rp-stack-sm">
            <button
              className="rp-btn rp-btn-full"
              data-variant="primary"
              data-testid="provision-retry"
              disabled={busy}
              onClick={() => setFlow((cur) => startProvisionRetry(cur, () => cloudflareSetup.reset()))}
            >
              {C.provisionRetry}
            </button>
            <button
              className="rp-btn rp-btn-full"
              data-variant="ghost"
              data-testid="provision-continue-without-sync"
              disabled={busy}
              onClick={onCloudflareLater}
            >
              {C.continueWithoutSync}
            </button>
          </div>
        </div>
      </AuthStage>
    );
  }

  if (flow.phase === "sync_done") {
    return (
      <AuthStage footer={<><IconShieldCheck /><span>{C.sealed}</span></>}>
        <div className="rp-stack" data-testid="setup-sync-done">
          <div className="rp-auth-head">
            <h1>{C.done}</h1>
            <p className="rp-muted">{flow.signInAddress ? C.syncDoneAddressNote : C.sealed}</p>
          </div>
          {flow.signInAddress ? (
            <div className="rp-kit-box">
              <div className="rp-kit-row">
                <div className="rp-muted rp-small">{C.address}</div>
                <div className="rp-kit-value rp-break" data-testid="sync-done-address">{flow.signInAddress}</div>
              </div>
            </div>
          ) : null}
          {flow.usedTokenPath ? (
            <p className="rp-notice" role="status" data-testid="token-delete-reminder">{C.tokenDeleteReminder}</p>
          ) : null}
          <button
            className="rp-btn rp-btn-full"
            data-variant="primary"
            data-testid="sync-done-back"
            onClick={() => finishIntoVault(flow.account)}
          >
            {C.syncReadyDone}
          </button>
        </div>
      </AuthStage>
    );
  }

  const canSubmit = !busy && password.length > 0 && confirm.length > 0;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setFlow((cur) => ({ ...cur, error: T.mismatch }));
      return;
    }
    setBusy(true);
    const pw = password;
    setPassword("");
    setConfirm("");
    try {
      await submitEnrollment({ ...flow, error: "" }, pw, makeDeps(), setFlow);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthStage
      footer={
        <>
          <IconShieldCheck />
          <span>{COPY.web.sessionNote}</span>
        </>
      }
    >
      <form className="rp-stack" data-testid="unlock-view" onSubmit={(e) => void submit(e)}>
        <Steps current="password" />
        <div className="rp-auth-head">
          <h1>{COPY.web.enrollTitle}</h1>
          <p className="rp-muted">{`${COPY.web.enrollBody} ${T.createBody}`}</p>
        </div>
        {flow.error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="unlock-error">{flow.error}</p> : null}
        <label className="rp-field">{T.password}
          <input data-testid="unlock-password" type="password" autoFocus autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="rp-field">{T.confirm}
          <input data-testid="unlock-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        <div className="rp-row-plain">
          <button className="rp-btn rp-grow" data-variant="primary" type="submit" data-testid="unlock-submit" disabled={!canSubmit}>{T.create}</button>
          {onBack ? <button className="rp-btn" data-variant="ghost" type="button" onClick={onBack}>{C.back}</button> : null}
        </div>
        <p className="rp-faint rp-small">{COPY.web.recoverHint}</p>
        <p className="rp-faint rp-small">{T.review}</p>
      </form>
    </AuthStage>
  );
}
