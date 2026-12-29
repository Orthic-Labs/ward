import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { COPY } from "../ui/copy";
import { messageOf, useSession } from "../ui/session";
import StartOverEmptyVault from "../ui/StartOverEmptyVault";
import { AuthStage, IconShieldCheck } from "../ui/WardChrome";
import { cloudflareSetup, registerOriginPinHandler, registerOwnershipVerifier } from "./cloudflare";
import { CLOUDFLARE_SETUP_WIRED } from "./config";
import ConnectCloudflare from "./ConnectCloudflare";
import { O } from "./copy";
import {
  acknowledgeKitAndProceed,
  continueWithoutSync,
  initialSetupFlowState,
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
 * Dedicated `/setup` route flow (the ONLY route whose CSP allows `https://dash.cloudflare.com`):
 * 1. New vault: Connect Cloudflare (OAuth PKCE surviving redirect reload, API token, or multi-account picker),
 *    then Create Master Password (Rust WASM core creates the vault), then IMMEDIATELY show the Emergency Kit
 *    (Secret Key) and require the user to confirm "I have saved it" BEFORE Cloudflare provisioning starts.
 *    Once confirmed, deploys the verified Worker bundle and executes `POST /v2/owner/claim`, showing the
 *    sign-in address on the final `sync_done` screen. If provisioning fails after saving the kit, the user
 *    goes to a retry / continue-without-sync screen — never back to the password form.
 * 2. Existing vault ("Turn on sync" or reload mid-provisioning): Connect Cloudflare (unlocking with master
 *    password + Secret Key if locked, or erasing an empty local vault to start over), provision & claim, then
 *    show the sign-in address and return to `/`.
 */
export default function SetupFlow() {
  const session = useSession();
  const cf = useSyncExternalStore(cloudflareSetup.subscribe, cloudflareSetup.getState);
  const [flow, setFlow] = useState<SetupFlowState>(() => initialSetupFlowState(CLOUDFLARE_SETUP_WIRED, false));
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [secretKey, setSecretKey] = useState("");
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
    if (flow.phase === "reconnect_cloudflare" || flow.enrolled || session.phase === "unlocked") {
      if (session.phase === "locked") {
        setFlow((cur) => ({ ...cur, phase: "unlock_existing", skippedCloudflare: false, error: "" }));
        return;
      }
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
    if (flow.phase === "reconnect_cloudflare" || flow.enrolled || existingVault) {
      setFlow((cur) => continueWithoutSync(cur, () => cloudflareSetup.reset()));
      window.location.assign("/");
      return;
    }
    cloudflareSetup.reset();
    setFlow((cur) => ({ ...cur, phase: "password", skippedCloudflare: true, error: "" }));
  }, [existingVault, flow.enrolled, flow.phase]);

  const handleStartOver = useCallback(() => {
    cloudflareSetup.reset();
    window.location.assign("/setup/");
  }, []);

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
        extra={session.phase === "locked" ? <StartOverEmptyVault onReset={handleStartOver} /> : null}
      />
    );
  }

  if (flow.phase === "unlock_existing" && session.phase === "locked") {
    const canUnlock = !busy && password.length > 0 && secretKey.trim().length > 0;
    const submitUnlock = async (e: FormEvent) => {
      e.preventDefault();
      if (!canUnlock) return;
      const pw = password;
      const sk = secretKey.trim();
      setPassword("");
      setSecretKey("");
      setBusy(true);
      setFlow((cur) => ({ ...cur, error: "" }));
      try {
        await session.call("unlock", { password: pw, secretKey: sk });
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
          {flow.error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="setup-unlock-error">{flow.error}</p> : null}
          <label className="rp-field">{T.password}
            <input data-testid="setup-unlock-password" type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="rp-field">{T.secretKey}
            <input data-testid="setup-unlock-secret-key" className="rp-mono" autoComplete="off" spellCheck={false} value={secretKey} onChange={(e) => setSecretKey(e.target.value)} />
            <span className="rp-faint rp-small">{T.secretKeyNote}</span>
          </label>
          <div className="rp-row-plain">
            <button className="rp-btn rp-grow" data-variant="primary" type="submit" data-testid="setup-unlock-submit" disabled={!canUnlock}>{C.unlockToSyncSubmit}</button>
            <button className="rp-btn" data-variant="ghost" type="button" onClick={() => window.location.assign("/")}>{C.back}</button>
          </div>
          <StartOverEmptyVault onReset={handleStartOver} />
        </form>
      </AuthStage>
    );
  }

  if (flow.phase === "kit" && flow.kit) {
    const willProvisionCloudflare = !flow.skippedCloudflare && cf.step === "connected";
    const onConfirmSaved = async () => {
      if (busy) return;
      setBusy(true);
      try {
        const next = await acknowledgeKitAndProceed(flow, makeDeps(), setFlow);
        if (next.phase === "done_local") {
          window.location.assign("/");
        }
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
          {willProvisionCloudflare ? (
            <p className="rp-muted rp-small">{C.kitNextCloudflare}</p>
          ) : null}
          <button
            className="rp-btn rp-btn-full"
            data-variant="primary"
            data-testid="kit-done"
            disabled={busy}
            onClick={() => void onConfirmSaved()}
          >
            {T.kitDone}
          </button>
        </div>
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
          {!existingVault ? <Steps current="kit" /> : null}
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
          {!existingVault ? <Steps current="kit" /> : null}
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
                setFlow((cur) => continueWithoutSync(cur, () => cloudflareSetup.reset()));
                window.location.assign("/");
              }}
            >
              {C.continueWithoutSync}
            </button>
          </div>
        </div>
      </AuthStage>
    );
  }

  if (flow.phase === "sync_done" || flow.phase === "done_local") {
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
            onClick={() => window.location.assign("/")}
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
