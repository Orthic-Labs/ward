import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { COPY } from "../ui/copy";
import { messageOf, useSession } from "../ui/session";
import { AuthStage, IconShieldCheck } from "../ui/WardChrome";
import { cloudflareSetup, registerOriginPinHandler, registerOwnershipVerifier } from "./cloudflare";
import { CLOUDFLARE_SETUP_WIRED } from "./config";
import ConnectCloudflare from "./ConnectCloudflare";
import { O } from "./copy";
import {
  continueWithoutSync,
  initialSetupFlowState,
  provisionExistingVault,
  startProvisionRetry,
  submitEnrollmentAndProvision,
  type SetupFlowDeps,
  type SetupFlowState,
} from "./setup-flow-logic";
import Steps from "./Steps";

const T = COPY.unlock;
const C = O.cloudflare;

/**
 * Dedicated `/setup` route flow (the ONLY route whose CSP allows `https://dash.cloudflare.com`):
 * 1. New vault: Connect Cloudflare (OAuth PKCE surviving redirect reload, API token, or multi-account picker),
 *    then Create Master Password (Rust WASM core creates the vault and prepares the root signing key + signed claim),
 *    then deploys the verified Worker bundle and executes `POST /v2/owner/claim`. If provisioning fails after enroll,
 *    the user goes to a retry / continue-without-sync screen — never back to the password form — so the Emergency Kit
 *    is always shown.
 * 2. Existing vault ("Turn on sync"): Connect Cloudflare (unlocking first if locked), provision & claim, then return to `/`.
 */
export default function SetupFlow() {
  const session = useSession();
  const cf = useSyncExternalStore(cloudflareSetup.subscribe, cloudflareSetup.getState);
  const [flow, setFlow] = useState<SetupFlowState>(() => initialSetupFlowState(CLOUDFLARE_SETUP_WIRED, false));
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const callbackRan = useRef(false);
  const existingProvisionTriggered = useRef(false);

  const existingVault = session.phase === "unlocked" || session.phase === "locked";

  // Pin the claimed Worker origin in IndexedDB once owner claim succeeds, and wire device-challenge
  // ownership proof for resuming after a late failure.
  useEffect(() => {
    registerOriginPinHandler(async (origin) => {
      await session.call("sync.set_origin", { origin });
    });
    registerOwnershipVerifier(async (origin) => {
      const res = await session.call("sync.verify_ownership", { origin });
      return res.verified;
    });
  }, [session]);

  // Complete Cloudflare OAuth redirect callback after full page reload on `/setup`.
  useEffect(() => {
    if (!CLOUDFLARE_SETUP_WIRED || callbackRan.current) return;
    const currentUrl = window.location.href;
    if (!cloudflareSetup.hasPendingCallback(currentUrl)) return;
    callbackRan.current = true;
    window.history.replaceState(null, "", "/setup/");
    void cloudflareSetup.finishCallback(currentUrl);
  }, []);

  const makeDeps = useCallback((): SetupFlowDeps => ({
    enroll: (pw) => session.call("enroll", { password: pw }),
    prepareOwnerClaim: () => session.call("sync.prepare_owner_claim", {}),
    provisionAndClaim: (claim) => cloudflareSetup.provisionAndClaim(claim),
    resetCloudflare: () => cloudflareSetup.reset(),
    isCloudflareConnected: () => cloudflareSetup.getState().step === "connected",
    isTokenPath: () => {
      const st = cloudflareSetup.getState() as { authMethod?: string | null };
      return st.authMethod === "token";
    },
    formatError: (err) => (err instanceof Error ? err.message : messageOf(err)),
  }), [session]);

  const runExistingProvision = useCallback(async (base: SetupFlowState) => {
    if (existingProvisionTriggered.current) return;
    existingProvisionTriggered.current = true;
    setBusy(true);
    try {
      await provisionExistingVault(base, makeDeps(), setFlow);
    } finally {
      setBusy(false);
      existingProvisionTriggered.current = false;
    }
  }, [makeDeps]);

  const onCloudflareConnected = useCallback(() => {
    if (flow.phase === "reconnect_cloudflare" || session.phase === "unlocked") {
      void runExistingProvision({ ...flow, skippedCloudflare: false, error: "" });
      return;
    }
    if (session.phase === "locked") {
      setFlow((cur) => ({ ...cur, phase: "unlock_existing", skippedCloudflare: false, error: "" }));
      return;
    }
    setFlow((cur) => ({ ...cur, phase: "password", skippedCloudflare: false, error: "" }));
  }, [flow, runExistingProvision, session.phase]);

  const onCloudflareLater = useCallback(() => {
    if (flow.phase === "reconnect_cloudflare") {
      setFlow((cur) => continueWithoutSync(cur, () => cloudflareSetup.reset()));
      return;
    }
    if (existingVault) {
      cloudflareSetup.reset();
      window.location.assign("/");
      return;
    }
    cloudflareSetup.reset();
    setFlow((cur) => ({ ...cur, phase: "password", skippedCloudflare: true, error: "" }));
  }, [existingVault, flow.phase]);

  if (session.phase === "loading") {
    return (
      <AuthStage>
        <p className="rp-muted" role="status">{C.startingVault}</p>
      </AuthStage>
    );
  }

  if ((flow.phase === "cloudflare" || flow.phase === "reconnect_cloudflare") && CLOUDFLARE_SETUP_WIRED) {
    return (
      <ConnectCloudflare
        setup={cloudflareSetup}
        onConnected={onCloudflareConnected}
        onLater={onCloudflareLater}
      />
    );
  }

  if (flow.phase === "unlock_existing" && session.phase === "locked") {
    const submitUnlock = async (e: FormEvent) => {
      e.preventDefault();
      if (!password || busy) return;
      const pw = password;
      setPassword("");
      setBusy(true);
      setFlow((cur) => ({ ...cur, error: "" }));
      try {
        await session.call("unlock", { password: pw });
        await provisionExistingVault({ ...flow, error: "" }, makeDeps(), setFlow);
      } catch (err) {
        setFlow((cur) => ({ ...cur, error: err instanceof Error ? err.message : messageOf(err) }));
      } finally {
        setBusy(false);
      }
    };
    return (
      <AuthStage footer={<><IconShieldCheck /><span>{C.sealed}</span></>}>
        <form className="rp-stack" data-testid="setup-unlock-existing" onSubmit={(e) => void submitUnlock(e)}>
          <div className="rp-auth-head">
            <h1>{C.unlockToSyncTitle}</h1>
            <p className="rp-muted">{C.unlockToSyncBody}</p>
          </div>
          {flow.error ? <p className="rp-notice" data-tone="bad" role="alert">{flow.error}</p> : null}
          <label className="rp-field">{T.password}
            <input type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <div className="rp-row-plain">
            <button className="rp-btn rp-grow" data-variant="primary" type="submit" disabled={busy || !password}>{C.unlockToSyncSubmit}</button>
            <button className="rp-btn" data-variant="ghost" type="button" onClick={() => window.location.assign("/")}>{C.back}</button>
          </div>
        </form>
      </AuthStage>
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
          {!existingVault ? <Steps current="password" /> : null}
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
          {flow.kit ? <Steps current="kit" /> : null}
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
              onClick={() => {
                if (flow.kit) {
                  setFlow((cur) => continueWithoutSync(cur, () => cloudflareSetup.reset()));
                } else {
                  cloudflareSetup.reset();
                  window.location.assign("/");
                }
              }}
            >
              {flow.kit ? C.continueWithoutSync : C.syncReadyDone}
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
            <p className="rp-muted">{C.sealed}</p>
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
            onClick={() => window.location.assign("/")}
          >
            {C.syncReadyDone}
          </button>
        </div>
      </AuthStage>
    );
  }

  if (flow.phase === "kit" && flow.kit) {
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
            {flow.kit.signInAddress ? (
              <>
                <hr className="rp-divider" />
                <div className="rp-kit-row">
                  <div className="rp-muted rp-small">{C.address}</div>
                  <div className="rp-kit-value rp-break" data-testid="kit-sign-in-address">{flow.kit.signInAddress}</div>
                </div>
              </>
            ) : null}
            <hr className="rp-divider" />
            <div className="rp-kit-row">
              <div className="rp-muted rp-small">{T.secretKey}</div>
              <div className="rp-kit-value" data-testid="secret-key">{flow.kit.secretKey}</div>
            </div>
          </div>
          {flow.usedTokenPath ? (
            <p className="rp-notice" role="status" data-testid="token-delete-reminder">{C.tokenDeleteReminder}</p>
          ) : null}
          <button
            className="rp-btn rp-btn-full"
            data-variant="primary"
            data-testid="kit-done"
            onClick={() => window.location.assign("/")}
          >
            {T.kitDone}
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
      await submitEnrollmentAndProvision({ ...flow, error: "" }, pw, makeDeps(), setFlow);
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
        {!flow.skippedCloudflare && cf.selectedAccountName ? (
          <p className="rp-notice" role="status">{C.connectedAccount(cf.selectedAccountName)}</p>
        ) : null}
        {flow.error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="unlock-error">{flow.error}</p> : null}
        <label className="rp-field">{T.password}
          <input data-testid="unlock-password" type="password" autoFocus autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="rp-field">{T.confirm}
          <input data-testid="unlock-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        <div className="rp-row-plain">
          <button className="rp-btn rp-grow" data-variant="primary" type="submit" data-testid="unlock-submit" disabled={!canSubmit}>{T.create}</button>
          <button className="rp-btn" data-variant="ghost" type="button" onClick={() => window.location.assign("/")}>{C.back}</button>
        </div>
        <p className="rp-faint rp-small">{T.review}</p>
      </form>
    </AuthStage>
  );
}
