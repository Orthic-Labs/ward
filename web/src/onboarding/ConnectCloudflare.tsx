import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { AuthStage, IconShieldCheck } from "../ui/WardChrome";
import type { CloudflareSetup } from "./cloudflare";
import { CLOUDFLARE_OAUTH_PUBLIC, LINKS } from "./config";
import { O } from "./copy";
import Steps from "./Steps";

const C = O.cloudflare;

/**
 * The Cloudflare step of sign-up. Everything it does is the setup's (`CloudflareSetup`, from @rightkit/vault-web): this
 * screen shows the setup's state, says what will be created and asked for, and passes the available setup path(s). The
 * only thing held here is the text of a token while it is being typed; it is handed over once and cleared.
 */
export default function ConnectCloudflare({
  setup,
  onConnected,
  onLater,
  onStartOAuth,
  oauthEnabled = CLOUDFLARE_OAUTH_PUBLIC,
  externalBusy = false,
  externalError = "",
  showSteps = true,
  extra,
}: {
  setup: CloudflareSetup;
  onConnected: () => void;
  onLater?: () => void;
  onStartOAuth?: () => void;
  oauthEnabled?: boolean;
  externalBusy?: boolean;
  externalError?: string;
  showSteps?: boolean;
  extra?: ReactNode;
}) {
  const { step, busy: setupBusy, error: setupError, accounts } = useSyncExternalStore(setup.subscribe, setup.getState);
  const [tokenOpen, setTokenOpen] = useState(!oauthEnabled);
  const [token, setToken] = useState("");
  const busy = setupBusy || externalBusy;
  const error = externalError || setupError;
  const showTokenForm = !oauthEnabled || tokenOpen;

  useEffect(() => {
    if (step === "connected") {
      onConnected();
    }
  }, [step, onConnected]);

  const submitToken = (e: FormEvent) => {
    e.preventDefault();
    const value = token;
    setToken("");
    void setup.connectWithToken(value);
  };

  if (step === "choosing_account" && accounts.length > 0) {
    return (
      <AuthStage>
        <div className="rp-stack" data-testid="cloudflare-accounts">
          {showSteps ? <Steps current="cloudflare" /> : null}
          <div className="rp-auth-head">
            <h1>{C.title}</h1>
            <p className="rp-muted">{C.chooseAccount}</p>
          </div>
          <div className="rp-stack-sm">
            {accounts.map((acct) => (
              <button
                key={acct.id}
                className="rp-btn rp-btn-full"
                data-testid={`cloudflare-account-${acct.id}`}
                disabled={busy}
                onClick={() => void setup.selectAccount(acct.id)}
              >
                {acct.name}
              </button>
            ))}
          </div>
          {onLater ? <button className="rp-btn" data-variant="ghost" type="button" onClick={onLater}>{C.later}</button> : null}
          {extra}
        </div>
      </AuthStage>
    );
  }

  return (
    <AuthStage
      footer={
        <>
          <IconShieldCheck />
          <span>{C.sealed}</span>
        </>
      }
    >
      <div className="rp-stack" data-testid="cloudflare-connect">
        {showSteps ? <Steps current="cloudflare" /> : null}
        <div className="rp-auth-head">
          <h1>{C.title}</h1>
          <p className="rp-muted">{C.body}</p>
        </div>
        {busy ? <p className="rp-notice" role="status">{step === "creating" ? C.creating : externalBusy ? C.popupWaiting : C.authorizing}</p> : null}
        {error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="cloudflare-error">{error}</p> : null}
        {oauthEnabled ? (
          <>
            <button
              className="rp-btn rp-btn-full"
              data-variant="primary"
              data-testid="cloudflare-start"
              disabled={busy}
              onClick={() => {
                if (onStartOAuth) onStartOAuth();
                else void setup.connect();
              }}
            >
              {C.connect}
            </button>
            <p className="rp-muted rp-small">{C.connectNote}</p>
          </>
        ) : null}
        <div className="rp-panel rp-stack-sm">
          <h2 className="rp-h3">{C.createsTitle}</h2>
          <ul className="rp-bullets">{C.creates.map((line) => <li key={line}>{line}</li>)}</ul>
          <h2 className="rp-h3">{C.asksTitle}</h2>
          <ul className="rp-bullets">{C.asks.map((line) => <li key={line}>{line}</li>)}</ul>
          <p className="rp-muted rp-small">{C.asksNote}</p>
        </div>
        <div className="rp-stack-sm">
          <a className="rp-link" href={LINKS.cloudflareSignUp} target="_blank" rel="noreferrer noopener">{C.noAccount}</a>
          {oauthEnabled ? (
            <button className="rp-link" type="button" aria-expanded={tokenOpen} data-testid="cloudflare-token-toggle" onClick={() => setTokenOpen((open) => !open)}>{C.useToken}</button>
          ) : null}
        </div>
        {showTokenForm ? (
          <form className="rp-panel rp-stack-sm" onSubmit={submitToken} data-testid="cloudflare-token-form">
            <h2 className="rp-h3">{C.tokenTitle}</h2>
            <p className="rp-muted rp-small">{C.tokenBody}</p>
            <a className="rp-link" href={setup.tokenTemplateUrl} target="_blank" rel="noreferrer noopener">{C.tokenOpen}</a>
            <label className="rp-field">{C.tokenLabel}
              <input data-testid="cloudflare-token" type="password" className="rp-mono" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} />
            </label>
            <button className="rp-btn rp-btn-full" data-variant={oauthEnabled ? undefined : "primary"} type="submit" disabled={busy || token === ""}>{C.tokenSubmit}</button>
          </form>
        ) : null}
        {onLater ? <button className="rp-btn" data-variant="ghost" type="button" disabled={busy} onClick={onLater}>{C.later}</button> : null}
        {extra}
      </div>
    </AuthStage>
  );
}
