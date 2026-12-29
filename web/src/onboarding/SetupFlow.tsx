import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { COPY } from "../ui/copy";
import { messageOf, useSession } from "../ui/session";
import StartOverEmptyVault from "../ui/StartOverEmptyVault";
import { AuthStage, IconShieldCheck } from "../ui/WardChrome";
import { capturePopupNonce, clearPopupNonce, createPopupBridgeClient } from "./cf-popup-bridge";
import { cloudflareSetup, registerOriginPinHandler, registerOwnershipVerifier } from "./cloudflare";
import { CLOUDFLARE_SETUP_WIRED } from "./config";
import ConnectCloudflare from "./ConnectCloudflare";
import { O } from "./copy";
import {
  initialSignUpFlowState,
  provisionExistingVault,
  startProvisionRetry,
  type SetupFlowDeps,
  type SetupFlowState,
} from "./setup-flow-logic";

const T = COPY.unlock;
const C = O.cloudflare;

/**
 * Isolated `/setup` route (the ONLY route whose CSP allows `https://dash.cloudflare.com`):
 * 1. Popup mode (`?popup=<nonce>` launched by `/`): immediately redirects to Cloudflare OAuth,
 *    completes the PKCE token exchange on return, asks the unlocked `/` tab for public claim data
 *    (`ownerRootSignKey` + signed `entryJson`) over a nonce-scoped same-origin BroadcastChannel,
 *    provisions + claims + revokes the OAuth token at `dash.cloudflare.com/oauth2/revoke`, notifies
 *    `/`, and closes itself. `/` stays open and unlocked throughout.
 * 2. Standalone mode (direct visit to `/setup/`): if locked, unlocks with Master Password + Secret Key
 *    (or offers Start over when `@rightkit/vault-web` reports an empty local vault) and provisions sync;
 *    if unenrolled, sends the user to `/` so sign-up opens the vault directly without reloading.
 */
export default function SetupFlow() {
  const session = useSession();
  const cf = useSyncExternalStore(cloudflareSetup.subscribe, cloudflareSetup.getState);
  const [popupNonce] = useState<string | null>(() => capturePopupNonce());
  const [popupDone, setPopupDone] = useState(false);
  const [popupError, setPopupError] = useState("");
  const [flow, setFlow] = useState<SetupFlowState>(() => initialSignUpFlowState(CLOUDFLARE_SETUP_WIRED, true));
  const [password, setPassword] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [busy, setBusy] = useState(false);
  const startedOAuth = useRef(false);
  const callbackRan = useRef(false);
  const provisionRunning = useRef(false);

  // Standalone mode: wire origin pin & ownership proof directly to this tab's session.
  useEffect(() => {
    if (popupNonce) return;
    registerOriginPinHandler(async (origin) => {
      await session.call("sync.set_origin", { origin });
    });
    registerOwnershipVerifier(async (origin) => {
      const res = await session.call("sync.verify_ownership", { origin });
      return res.verified;
    });
  }, [popupNonce, session]);

  // Complete Cloudflare OAuth redirect callback after full page reload on `/setup`.
  useEffect(() => {
    if (!CLOUDFLARE_SETUP_WIRED || callbackRan.current) return;
    const currentUrl = window.location.href;
    if (!cloudflareSetup.hasPendingCallback(currentUrl)) return;
    callbackRan.current = true;
    window.history.replaceState(null, "", "/setup/");
    void cloudflareSetup.finishCallback(currentUrl);
  }, []);

  // Popup mode: if launched with `?popup=<nonce>` (and not returning from OAuth), immediately start OAuth.
  useEffect(() => {
    if (!CLOUDFLARE_SETUP_WIRED || !popupNonce || startedOAuth.current) return;
    const currentUrl = window.location.href;
    if (cloudflareSetup.hasPendingCallback(currentUrl)) return;
    const params = new URL(currentUrl).searchParams;
    if (!params.has("popup")) return;
    startedOAuth.current = true;
    window.history.replaceState(null, "", "/setup/");
    void cloudflareSetup.connect();
  }, [popupNonce]);

  // Popup mode: once OAuth connected (and account selected), provision via BroadcastChannel to unlocked `/` tab.
  useEffect(() => {
    if (!popupNonce || cf.step !== "connected" || provisionRunning.current) return;
    provisionRunning.current = true;
    const bridge = createPopupBridgeClient(popupNonce);
    registerOriginPinHandler((origin) => bridge.pinOrigin(origin));
    registerOwnershipVerifier((origin) => bridge.verifyOwnership(origin));

    void (async () => {
      try {
        const claim = await bridge.requestOwnerClaim();
        const signInAddress = await cloudflareSetup.provisionAndClaim(claim);
        clearPopupNonce();
        bridge.sendDone(signInAddress);
        bridge.close();
        setPopupDone(true);
        try {
          window.close();
        } catch {
          // Fallback message shown when browser blocks script window.close().
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : messageOf(err);
        clearPopupNonce();
        bridge.sendError(message);
        bridge.close();
        setPopupError(message);
      } finally {
        provisionRunning.current = false;
      }
    })();
  }, [cf.step, popupNonce]);

  // Popup mode: propagate OAuth failures back to opener.
  useEffect(() => {
    if (!popupNonce || cf.step !== "failed" || !cf.error) return;
    const bridge = createPopupBridgeClient(popupNonce);
    clearPopupNonce();
    bridge.sendError(cf.error);
    bridge.close();
    setPopupError(cf.error);
  }, [cf.error, cf.step, popupNonce]);

  // Standalone mode: unenrolled visits to `/setup/` go to `/` so sign-up opens the vault directly.
  useEffect(() => {
    if (popupNonce) return;
    if (session.phase === "unenrolled" && !cloudflareSetup.hasPendingCallback(window.location.href)) {
      window.location.assign("/");
    }
  }, [popupNonce, session.phase]);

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

  const onStandaloneConnected = useCallback(() => {
    if (session.phase === "locked") {
      setFlow((cur) => ({ ...cur, phase: "unlock_existing", skippedCloudflare: false, error: "" }));
      return;
    }
    if (provisionRunning.current) return;
    provisionRunning.current = true;
    setBusy(true);
    void provisionExistingVault({ ...flow, skippedCloudflare: false, error: "" }, makeDeps(), setFlow).finally(() => {
      setBusy(false);
      provisionRunning.current = false;
    });
  }, [flow, makeDeps, session.phase]);

  const handleStartOver = useCallback(() => {
    cloudflareSetup.reset();
    window.location.assign("/");
  }, []);

  // --- Popup mode UI ---
  if (popupNonce) {
    if (popupDone) {
      return (
        <AuthStage footer={<><IconShieldCheck /><span>{C.sealed}</span></>}>
          <div className="rp-stack" data-testid="setup-popup-done">
            <div className="rp-auth-head">
              <h1>{C.popupDoneTitle}</h1>
              <p className="rp-muted">{C.popupDoneBody}</p>
            </div>
            <button className="rp-btn rp-btn-full" data-variant="primary" type="button" onClick={() => window.close()}>
              {C.syncReadyDone}
            </button>
          </div>
        </AuthStage>
      );
    }
    if (popupError) {
      return (
        <AuthStage footer={<><IconShieldCheck /><span>{C.sealed}</span></>}>
          <div className="rp-stack" data-testid="setup-popup-error">
            <div className="rp-auth-head">
              <h1>{C.provisionFailedTitle}</h1>
            </div>
            <p className="rp-notice" data-tone="bad" role="alert">{popupError}</p>
            <button className="rp-btn rp-btn-full" data-variant="ghost" type="button" onClick={() => window.close()}>
              {C.back}
            </button>
          </div>
        </AuthStage>
      );
    }
    if (cf.step === "choosing_account" && cf.accounts.length > 0) {
      return (
        <ConnectCloudflare
          setup={cloudflareSetup}
          showSteps={false}
          onConnected={() => {}}
          onLater={() => {
            const bridge = createPopupBridgeClient(popupNonce);
            clearPopupNonce();
            bridge.sendCancelled();
            bridge.close();
            window.close();
          }}
        />
      );
    }
    return (
      <AuthStage footer={<><IconShieldCheck /><span>{C.sealed}</span></>}>
        <div className="rp-stack" data-testid="setup-popup-working">
          <div className="rp-auth-head">
            <h1>{cf.step === "creating" || cf.step === "connected" ? C.creating : C.authorizing}</h1>
            <p className="rp-muted">{C.sealed}</p>
          </div>
          <p className="rp-notice" role="status">{cf.step === "creating" || cf.step === "connected" ? C.creating : C.authorizing}</p>
        </div>
      </AuthStage>
    );
  }

  // --- Standalone `/setup/` mode ---
  if (session.phase === "loading" || session.phase === "unenrolled") {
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
        showSteps={false}
        onConnected={onStandaloneConnected}
        onLater={() => {
          cloudflareSetup.reset();
          window.location.assign("/");
        }}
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

  if (flow.phase === "provisioning") {
    return (
      <AuthStage footer={<><IconShieldCheck /><span>{C.sealed}</span></>}>
        <div className="rp-stack" data-testid="setup-provisioning">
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
      <AuthStage footer={<><IconShieldCheck /><span>{COPY.web.sessionNote}</span></>}>
        <div className="rp-stack" data-testid="setup-provision-failed">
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
                cloudflareSetup.reset();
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
