import { useState, useSyncExternalStore, type FormEvent } from "react";
import { AuthStage, IconShieldCheck } from "../ui/WardChrome";
import type { CloudflareSetup } from "./cloudflare";
import { LINKS } from "./config";
import { O } from "./copy";
import Steps from "./Steps";

const C = O.cloudflare;

/**
 * The Cloudflare step of sign-up. Everything it does is the setup's (`CloudflareSetup`, from @rightkit/vault-web): this
 * screen shows the setup's state, says what will be created and asked for, and passes the two ways to start. The only
 * thing held here is the text of a token while it is being typed; it is handed over once and cleared.
 */
export default function ConnectCloudflare({ setup, onDone, onLater }: { setup: CloudflareSetup; onDone: () => void; onLater?: () => void }) {
  const { step, busy, error, signInAddress, accounts } = useSyncExternalStore(setup.subscribe, setup.getState);
  const [tokenOpen, setTokenOpen] = useState(false);
  const [token, setToken] = useState("");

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
          <Steps current="cloudflare" />
          <div className="rp-auth-head">
            <h1>{C.title}</h1>
            <p className="rp-muted">Choose which Cloudflare account will hold your encrypted vault.</p>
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
        </div>
      </AuthStage>
    );
  }

  if (step === "done") {
    return (
      <AuthStage>
        <div className="rp-stack" data-testid="cloudflare-done">
          <Steps current="cloudflare" />
          <div className="rp-auth-head">
            <h1>{C.done}</h1>
            <p className="rp-muted">{C.sealed}</p>
          </div>
          <div className="rp-kit-box">
            <div className="rp-kit-row">
              <div className="rp-muted rp-small">{C.address}</div>
              <div className="rp-kit-value rp-break" data-testid="cloudflare-address">{signInAddress}</div>
            </div>
          </div>
          <button className="rp-btn rp-btn-full" data-variant="primary" data-testid="cloudflare-continue" onClick={onDone}>{C.continue}</button>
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
        <Steps current="cloudflare" />
        <div className="rp-auth-head">
          <h1>{C.title}</h1>
          <p className="rp-muted">{C.body}</p>
        </div>
        {busy ? <p className="rp-notice" role="status">{step === "creating" ? C.creating : C.authorizing}</p> : null}
        {error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="cloudflare-error">{error}</p> : null}
        <button className="rp-btn rp-btn-full" data-variant="primary" data-testid="cloudflare-start" disabled={busy} onClick={() => void setup.connect()}>{C.connect}</button>
        <p className="rp-faint rp-small">{C.connectNote}</p>
        <div className="rp-panel rp-stack-sm">
          <h2 className="rp-h3">{C.createsTitle}</h2>
          <ul className="rp-bullets">{C.creates.map((line) => <li key={line}>{line}</li>)}</ul>
          <h2 className="rp-h3">{C.asksTitle}</h2>
          <ul className="rp-bullets">{C.asks.map((line) => <li key={line}>{line}</li>)}</ul>
          <p className="rp-muted rp-small">{C.asksNote}</p>
        </div>
        <div className="rp-stack-sm">
          <a className="rp-link" href={LINKS.cloudflareSignUp} target="_blank" rel="noreferrer noopener">{C.noAccount}</a>
          <button className="rp-link" type="button" aria-expanded={tokenOpen} data-testid="cloudflare-token-toggle" onClick={() => setTokenOpen((open) => !open)}>{C.useToken}</button>
        </div>
        {tokenOpen ? (
          <form className="rp-panel rp-stack-sm" onSubmit={submitToken} data-testid="cloudflare-token-form">
            <h2 className="rp-h3">{C.tokenTitle}</h2>
            <p className="rp-muted rp-small">{C.tokenBody}</p>
            <a className="rp-link" href={setup.tokenTemplateUrl} target="_blank" rel="noreferrer noopener">{C.tokenOpen}</a>
            <label className="rp-field">{C.tokenLabel}
              <input data-testid="cloudflare-token" type="password" className="rp-mono" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} />
            </label>
            <button className="rp-btn" type="submit" disabled={busy || token === ""}>{C.tokenSubmit}</button>
          </form>
        ) : null}
        {onLater ? <button className="rp-btn" data-variant="ghost" type="button" disabled={busy} onClick={onLater}>{C.later}</button> : null}
      </div>
    </AuthStage>
  );
}
