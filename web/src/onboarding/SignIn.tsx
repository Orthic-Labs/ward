import { useEffect, useRef, useState, type FormEvent } from "react";
import { VaultCallError } from "@rightkit/vault-web";
import { signUpStore } from "../lib/signup-store";
import { copySecret } from "../ui/clipboard";
import { COPY } from "../ui/copy";
import { messageOf, useSession } from "../ui/session";
import { WardMark } from "../ui/WardChrome";
import { O } from "./copy";

const T = O.signIn;
// The account and proof refusals are fixed sentences of our own from the core; show them as they are.
const said = (error: unknown): string =>
  error instanceof VaultCallError && ["sign_in", "throttled", "sync", "invalid", "conflict", "format"].includes(error.code) ? error.message : messageOf(error);
const S = O.signUp;

/** W4 + R9: two-level sign-in (email/TOTP or OAuth) and Contracts 1.2 recovery with RPR1- code rotation. */
export default function SignIn({ onCreate }: { onCreate: () => void }) {
  const { call, opened } = useSession();
  const [mode, setMode] = useState<"signin" | "recover">(() => (signUpStore.recoveryRedirect() ? "recover" : "signin"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [oauthProvider, setOauthProvider] = useState<"google" | "apple" | null>(null);
  const [idToken, setIdToken] = useState("");
  const [nonce, setNonce] = useState("");
  const [rebindOpen, setRebindOpen] = useState(false);
  const [rebindEmail, setRebindEmail] = useState("");
  const [rebindPassword, setRebindPassword] = useState("");
  const [rebindTotp, setRebindTotp] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [found, setFound] = useState<{ syncAddress: string | null }>();
  const [master, setMaster] = useState("");

  // R9 + Contracts 1.2 recovery form inputs; every protocol/crypto step runs in Rust (`rightkit-vault-wasm`).
  const [cfProved, setCfProved] = useState(false);
  const [recoverMethod, setRecoverMethod] = useState<"code" | "prf">("code");
  const [recoverSecret, setRecoverSecret] = useState("");
  const [newMaster, setNewMaster] = useState("");
  const [confirmMaster, setConfirmMaster] = useState("");
  const [rotated, setRotated] = useState<{ account: string; newRecoveryCode: string }>();
  const [rotatedSaved, setRotatedSaved] = useState(false);
  const handledRedirect = useRef(false);

  useEffect(() => {
    if (handledRedirect.current) return;
    handledRedirect.current = true;
    const pending = signUpStore.recoveryRedirect();
    const query = window.location.search;
    if (!pending || query === "") return;
    window.history.replaceState(null, "", window.location.pathname);
    signUpStore.forgetRecoveryRedirect();
    setMode("recover");
    setBusy(true);
    setError("");
    void call("recover_cf_returned", { query, ...pending }).then(
      () => setCfProved(true),
      (refused: unknown) => setError(said(refused)),
    ).finally(() => setBusy(false));
  }, [call]);

  const prove = async (e: FormEvent) => {
    e.preventDefault();
    const typed = master;
    setMaster("");
    setBusy(true);
    setError("");
    try {
      const joined = await call("sign_in_prove", { password: typed });
      opened(joined.account);
    } catch (refused) {
      setError(said(refused));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const typed = password;
    setPassword("");
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setFound(await call("sign_in", { email, password: typed, totp }));
    } catch (refused) {
      setError(said(refused));
    } finally {
      setBusy(false);
    }
  };

  const submitOAuth = async (e: FormEvent) => {
    e.preventDefault();
    if (!oauthProvider) return;
    const token = idToken;
    setIdToken("");
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setFound(await call("sign_in_oauth", { provider: oauthProvider, idToken: token, ...(nonce ? { nonce } : {}) }));
      setOauthProvider(null);
      setNonce("");
    } catch (refused) {
      setError(said(refused));
    } finally {
      setBusy(false);
    }
  };

  const submitRebind = async (e: FormEvent) => {
    e.preventDefault();
    const typed = rebindPassword;
    setRebindPassword("");
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await call(mode === "recover" ? "recover_bind_email" : "sign_in_bind_email", {
        email: rebindEmail,
        password: typed,
        ...(rebindTotp ? { totpSeed: rebindTotp } : {}),
      });
      setFound(updated);
      setRebindTotp("");
      setRebindOpen(false);
      setNotice(T.rebindDone);
    } catch (refused) {
      setError(said(refused));
    } finally {
      setBusy(false);
    }
  };

  const startCfRecovery = async () => {
    setBusy(true);
    setError("");
    try {
      const consent = await call("recover_cf_consent", {});
      signUpStore.keepRecoveryRedirect(consent.tabKey, consent.sealed);
      window.location.assign(consent.url);
    } catch (refused) {
      setError(said(refused));
      setBusy(false);
    }
  };

  const submitRecover = async (e: FormEvent) => {
    e.preventDefault();
    const secret = recoverSecret;
    const nextPassword = newMaster;
    setRecoverSecret("");
    setNewMaster("");
    setConfirmMaster("");
    setBusy(true);
    setError("");
    try {
      const done = await call("recover_complete", { method: recoverMethod, secret, newPassword: nextPassword });
      setRotated(done);
    } catch (refused) {
      setError(said(refused));
    } finally {
      setBusy(false);
    }
  };

  if (rotated) {
    return (
      <div className="wd-start">
        <header className="wd-start-bar">
          <span className="rp-bar-brand"><WardMark /><span>{COPY.app}</span></span>
        </header>
        <main className="wd-start-main">
          <section className="rp-panel rp-stack wd-narrow" data-testid="recovery-rotated">
            <h1>{T.rotatedTitle}</h1>
            <p className="rp-muted">{T.rotatedBody}</p>
            <div className="rp-mono rp-break wd-code" data-testid="rotated-recovery-code">{rotated.newRecoveryCode}</div>
            <div className="rp-row-plain">
              <button className="rp-btn" type="button" onClick={() => void copySecret(rotated.newRecoveryCode)}>{S.copy}</button>
            </div>
            <label className="rp-row-plain">
              <input type="checkbox" checked={rotatedSaved} onChange={(e) => setRotatedSaved(e.target.checked)} />
              {T.rotatedSaved}
            </label>
            <button className="rp-btn" data-variant="primary" type="button" disabled={!rotatedSaved} onClick={() => opened(rotated.account)}>{T.rotatedOpen}</button>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="wd-start">
      <header className="wd-start-bar">
        <span className="rp-bar-brand"><WardMark /><span>{COPY.app}</span></span>
        <span>{T.newHere} <button className="rp-link" type="button" onClick={onCreate}>{T.createLink}</button></span>
      </header>
      {mode === "recover" ? (
        <main className="wd-start-main wd-split-start" data-testid="recovery-view">
          <section className="rp-stack">
            <h1>{T.recoverTitle}</h1>
            <p className="rp-muted">{T.recoverBody}</p>
            {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
            {notice ? <p className="rp-notice" role="status">{notice}</p> : null}
            {cfProved ? <p className="rp-notice" role="status" data-testid="recovery-cf-proved">{T.cfProved}</p> : null}
            <div className="rp-row-plain">
              <button className="rp-btn" data-variant="primary" type="button" data-testid="recovery-cf-prove" disabled={busy} onClick={() => void startCfRecovery()}>{T.cfProve}</button>
              <button className="rp-btn" data-variant="ghost" type="button" onClick={() => { setMode("signin"); setError(""); }}>{T.backToSignIn}</button>
            </div>
            {cfProved ? (
              <form className="rp-panel rp-stack" data-testid="recovery-bind-email" onSubmit={(e) => void submitRebind(e)}>
                <h2>{T.recoverBindTitle}</h2>
                <label className="rp-field">{S.email}<input type="email" autoComplete="username" value={rebindEmail} onChange={(e) => setRebindEmail(e.target.value)} /></label>
                <label className="rp-field">{S.accountPassword}<input type="password" autoComplete="new-password" value={rebindPassword} onChange={(e) => setRebindPassword(e.target.value)} /></label>
                <label className="rp-field">{S.totp}<input autoComplete="off" value={rebindTotp} onChange={(e) => setRebindTotp(e.target.value)} /></label>
                <button className="rp-btn" type="submit" disabled={busy || rebindEmail === "" || rebindPassword === ""}>{T.recoverBindSubmit}</button>
              </form>
            ) : null}
          </section>
          <form className="rp-panel rp-stack" data-testid="recovery-complete" onSubmit={(e) => void submitRecover(e)}>
            <h2>{T.recoverVaultTitle}</h2>
            <div className="rp-row-plain">
              <label className="rp-row-plain"><input type="radio" name="recover-method" checked={recoverMethod === "code"} onChange={() => setRecoverMethod("code")} />{T.methodCode}</label>
              <label className="rp-row-plain"><input type="radio" name="recover-method" checked={recoverMethod === "prf"} onChange={() => setRecoverMethod("prf")} />{T.methodPrf}</label>
            </div>
            <label className="rp-field">
              {recoverMethod === "code" ? T.recoveryCode : T.prfSecret}
              <input type="password" autoComplete="off" value={recoverSecret} onChange={(e) => setRecoverSecret(e.target.value)} />
            </label>
            <label className="rp-field">{T.newMaster}<input type="password" autoComplete="new-password" value={newMaster} onChange={(e) => setNewMaster(e.target.value)} /></label>
            <label className="rp-field">{T.confirmMaster}<input type="password" autoComplete="new-password" value={confirmMaster} onChange={(e) => setConfirmMaster(e.target.value)} /></label>
            {confirmMaster !== "" && confirmMaster !== newMaster ? <p className="rp-faint rp-small">{S.mismatch}</p> : null}
            <button className="rp-btn" data-variant="primary" type="submit" disabled={busy || !cfProved || recoverSecret === "" || newMaster === "" || newMaster !== confirmMaster}>{T.recoverSubmit}</button>
          </form>
        </main>
      ) : (
        <main className="wd-start-main wd-split-start">
          <form className="rp-stack" data-testid="sign-in" onSubmit={(e) => void submit(e)}>
            <p className="rp-faint rp-small">{T.level1}</p>
            <h1>{T.title}</h1>
            <button className="rp-btn rp-btn-full" type="button" onClick={() => setOauthProvider(oauthProvider === "google" ? null : "google")}>{T.google}</button>
            <button className="rp-btn rp-btn-full" type="button" onClick={() => setOauthProvider(oauthProvider === "apple" ? null : "apple")}>{T.apple}</button>
            <button className="rp-btn rp-btn-full" type="button" onClick={() => { setMode("recover"); setError(""); }}>{T.cloudflare}</button>
            {oauthProvider ? (
              <div className="rp-panel rp-stack" data-testid="sign-in-oauth">
                <p className="rp-small">{T.oauthTitle} ({oauthProvider})</p>
                <label className="rp-field">{T.oauthToken}<input type="password" autoComplete="off" value={idToken} onChange={(e) => setIdToken(e.target.value)} /></label>
                <label className="rp-field">{T.oauthNonce}<input autoComplete="off" value={nonce} onChange={(e) => setNonce(e.target.value)} /></label>
                <button className="rp-btn" type="button" disabled={busy || idToken === ""} onClick={(e) => void submitOAuth(e)}>{T.oauthSubmit}</button>
              </div>
            ) : null}
            <p className="rp-muted rp-small">{T.orEmail}</p>
            <label className="rp-field">{S.email}<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="rp-field">{S.accountPassword}<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            <label className="rp-field">{S.totp}<input inputMode="numeric" autoComplete="one-time-code" value={totp} onChange={(e) => setTotp(e.target.value)} /></label>
            {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
            {notice ? <p className="rp-notice" role="status">{notice}</p> : null}
            <div className="rp-row-plain">
              <button className="rp-btn" data-variant="primary" type="submit" disabled={busy || email === "" || password === ""}>{T.continue}</button>
              <span className="rp-faint rp-small">{T.different}</span>
            </div>
            {found ? (
              <div className="rp-stack">
                <button className="rp-link" type="button" onClick={() => setRebindOpen((v) => !v)}>{T.rebindTitle}</button>
                {rebindOpen ? (
                  <div className="rp-panel rp-stack" data-testid="sign-in-rebind">
                    <label className="rp-field">{S.email}<input type="email" autoComplete="username" value={rebindEmail} onChange={(e) => setRebindEmail(e.target.value)} /></label>
                    <label className="rp-field">{S.accountPassword}<input type="password" autoComplete="new-password" value={rebindPassword} onChange={(e) => setRebindPassword(e.target.value)} /></label>
                    <label className="rp-field">{S.totp}<input autoComplete="off" value={rebindTotp} onChange={(e) => setRebindTotp(e.target.value)} /></label>
                    <button className="rp-btn" type="button" disabled={busy || rebindEmail === "" || rebindPassword === ""} onClick={(e) => void submitRebind(e)}>{T.rebindSubmit}</button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </form>
          <form className="rp-panel rp-stack" data-testid="sign-in-open" onSubmit={(e) => void prove(e)}>
            <p className="rp-faint rp-small">{T.level2}</p>
            <h1>{T.openTitle}</h1>
            <p className="rp-muted">{T.locked}</p>
            {found?.syncAddress ? <p className="rp-mono rp-break" data-testid="found-address">{found.syncAddress}</p> : null}
            <label className="rp-field">{S.masterPassword}<input type="password" autoComplete="current-password" disabled={!found?.syncAddress} placeholder={found?.syncAddress ? "" : T.enterAfter} value={master} onChange={(e) => setMaster(e.target.value)} /></label>
            <div className="rp-row-plain">
              <button className="rp-btn" type="submit" disabled={busy || master === "" || !found?.syncAddress}>{busy && master === "" && found ? T.proving : T.unlock}</button>
              <span className="rp-faint rp-small">{T.never}</span>
            </div>
            <p className="rp-faint rp-small">
              {T.lost} <button className="rp-link" type="button" data-testid="open-recovery" onClick={() => { setMode("recover"); setError(""); }}>{T.recoverAction}</button>
            </p>
          </form>
        </main>
      )}
    </div>
  );
}
