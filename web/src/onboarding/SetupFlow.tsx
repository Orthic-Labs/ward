import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { COPY } from "../ui/copy";
import { messageOf, useSession } from "../ui/session";
import { AuthStage, IconShieldCheck } from "../ui/WardChrome";
import { cloudflareSetup, registerOriginPinHandler, registerOwnershipVerifier } from "./cloudflare";
import { CLOUDFLARE_SETUP_WIRED } from "./config";
import ConnectCloudflare from "./ConnectCloudflare";
import { O } from "./copy";
import Steps from "./Steps";

const T = COPY.unlock;
const C = O.cloudflare;

type SetupPhase = "cloudflare" | "password" | "provisioning" | "kit";

interface KitRecord {
  readonly account: string;
  readonly secretKey: string;
  readonly signInAddress: string;
}

/**
 * Dedicated `/setup` route flow (the ONLY route whose CSP allows `https://dash.cloudflare.com`):
 * 1. Connect Cloudflare (OAuth PKCE surviving redirect reload, API token, or multi-account picker).
 * 2. Create Master Password (Rust WASM core creates the vault and prepares the root signing key + signed claim entry),
 *    then deploys the verified Worker bundle and executes `POST /v2/owner/claim` as the last setup step.
 * 3. Emergency Kit displaying Account ID, Sign-in address, and Secret Key, then returns to `/` (strict vault CSP).
 */
export default function SetupFlow() {
  const session = useSession();
  const cf = useSyncExternalStore(cloudflareSetup.subscribe, cloudflareSetup.getState);
  const [phase, setPhase] = useState<SetupPhase>(() => (CLOUDFLARE_SETUP_WIRED ? "cloudflare" : "password"));
  const [skippedCloudflare, setSkippedCloudflare] = useState(!CLOUDFLARE_SETUP_WIRED);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [kit, setKit] = useState<KitRecord | null>(null);
  const callbackRan = useRef(false);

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
    window.history.replaceState(null, "", "/setup");
    void cloudflareSetup.finishCallback(currentUrl);
  }, []);

  const onCloudflareConnected = useCallback(() => {
    setSkippedCloudflare(false);
    setPhase("password");
  }, []);

  const onCloudflareLater = useCallback(() => {
    cloudflareSetup.reset();
    setSkippedCloudflare(true);
    setPhase("password");
  }, []);

  if (session.phase === "loading") {
    return (
      <AuthStage>
        <p className="rp-muted" role="status">Starting encrypted vault…</p>
      </AuthStage>
    );
  }

  if (phase === "cloudflare" && CLOUDFLARE_SETUP_WIRED) {
    return (
      <ConnectCloudflare
        setup={cloudflareSetup}
        onConnected={onCloudflareConnected}
        onLater={onCloudflareLater}
      />
    );
  }

  if (phase === "provisioning") {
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
          <Steps current="password" />
          <div className="rp-auth-head">
            <h1>{C.creating}</h1>
            <p className="rp-muted">{C.sealed}</p>
          </div>
          <p className="rp-notice" role="status">{C.creating}</p>
        </div>
      </AuthStage>
    );
  }

  if (phase === "kit" && kit) {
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
            {kit.signInAddress ? (
              <>
                <hr className="rp-divider" />
                <div className="rp-kit-row">
                  <div className="rp-muted rp-small">{C.address}</div>
                  <div className="rp-kit-value rp-break" data-testid="kit-sign-in-address">{kit.signInAddress}</div>
                </div>
              </>
            ) : null}
            <hr className="rp-divider" />
            <div className="rp-kit-row">
              <div className="rp-muted rp-small">{T.secretKey}</div>
              <div className="rp-kit-value" data-testid="secret-key">{kit.secretKey}</div>
            </div>
          </div>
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
      setError(T.mismatch);
      return;
    }
    setError("");
    setBusy(true);
    const pw = password;
    setPassword("");
    setConfirm("");
    try {
      const enrolled = await session.call("enroll", { password: pw });
      let signInAddress = "";
      if (!skippedCloudflare && cf.step === "connected") {
        setPhase("provisioning");
        const prepared = await session.call("sync.prepare_owner_claim", {});
        signInAddress = await cloudflareSetup.provisionAndClaim({
          ownerRootSignKey: prepared.ownerRootSignKey,
          entryJson: prepared.entryJson,
        });
      }
      setKit({ account: enrolled.account, secretKey: enrolled.kit, signInAddress });
      setPhase("kit");
    } catch (err) {
      setPhase("password");
      setError(err instanceof Error ? err.message : messageOf(err));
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
        {!skippedCloudflare && cf.selectedAccountName ? (
          <p className="rp-notice" role="status">Cloudflare account connected: {cf.selectedAccountName}</p>
        ) : null}
        {error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="unlock-error">{error}</p> : null}
        <label className="rp-field">{T.password}
          <input data-testid="unlock-password" type="password" autoFocus autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="rp-field">{T.confirm}
          <input data-testid="unlock-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        <div className="rp-row-plain">
          <button className="rp-btn rp-grow" data-variant="primary" type="submit" data-testid="unlock-submit" disabled={!canSubmit}>{T.create}</button>
          <button className="rp-btn" data-variant="ghost" type="button" onClick={() => window.location.assign("/")}>{COPY.nav.all === "All items" ? "Back" : "Back"}</button>
        </div>
        <p className="rp-faint rp-small">{T.review}</p>
      </form>
    </AuthStage>
  );
}
