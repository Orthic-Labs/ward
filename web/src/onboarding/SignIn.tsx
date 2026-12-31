import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { assertRecoveryPasskey, VaultCallError, webauthnAvailable, type AccountSession } from "@rightkit/vault-web";
import { signUpStore } from "../lib/signup-store";
import { COPY } from "../ui/copy";
import { passkeyMessage } from "../ui/PasskeyPanels";
import { messageOf, useSession } from "../ui/session";
import { WardMark } from "../ui/WardChrome";
import { ACCOUNT_SIGN_IN } from "./config";
import { O } from "./copy";

const T = O.signIn;
// The account and proof refusals are fixed sentences of our own from the core; show them as they are.
const said = (error: unknown): string =>
  error instanceof VaultCallError && ["sign_in", "throttled", "sync", "invalid", "conflict", "format"].includes(error.code) ? error.message : messageOf(error);
const S = O.signUp;

/**
 * W4 + R9. Level 1 is the account site's: this page shows who is signed in there, as the core reads it, and never asks
 * for an account password. Level 2 is the master password. Also Contracts v1.4 recovery with RPR1- code rotation.
 */
export default function SignIn({
  onCreate,
  initialMode,
  onBack,
}: {
  onCreate: () => void;
  initialMode?: "signin" | "recover";
  onBack?: () => void;
}) {
  const { call, opened } = useSession();
  const [mode, setMode] = useState<"signin" | "recover">(() =>
    initialMode ?? (signUpStore.recoveryRedirect() ? "recover" : "signin"),
  );
  const [notice, setNotice] = useState("");
  const canUsePasskey = webauthnAvailable();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [session, setSession] = useState<AccountSession>();
  const [master, setMaster] = useState("");

  // R9 + Contracts v1.4 recovery inputs; every protocol/crypto step runs in Rust (`rightkit-vault-wasm`).
  const [cfProved, setCfProved] = useState(false);
  const [prfSaltHex, setPrfSaltHex] = useState("");
  const [recoverMethod, setRecoverMethod] = useState<"code" | "prf">("code");
  const [recoverCode, setRecoverCode] = useState("");
  const [newMaster, setNewMaster] = useState("");
  const [confirmMaster, setConfirmMaster] = useState("");
  const handledRedirect = useRef(false);

  const askSession = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      setSession(await call("sign_in_session", {}));
    } catch (refused) {
      setError(said(refused));
    } finally {
      setBusy(false);
    }
  }, [call]);

  useEffect(() => {
    if (handledRedirect.current) return;
    handledRedirect.current = true;

    const pendingCf = signUpStore.recoveryRedirect();
    const query = window.location.search;
    if (pendingCf && query !== "") {
      window.history.replaceState(null, "", window.location.pathname);
      setMode("recover");
      setBusy(true);
      setError("");
      void call("recover_cf_returned", { query, ...pendingCf }).then(
        (res) => {
          // Only once the core has taken it: a refused address must not end a recovery that is still open.
          signUpStore.forgetRecoveryRedirect();
          setCfProved(true);
          setPrfSaltHex(res.prfSaltHex ?? "");
        },
        (refused: unknown) => setError(said(refused)),
      ).finally(() => setBusy(false));
      return;
    }

    void askSession();
  }, [call, askSession]);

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

  const moveToSession = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await call("recover_bind_session", {});
      setNotice(T.moved);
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
    const typedCode = recoverCode;
    const nextPassword = newMaster;
    setRecoverCode("");
    setNewMaster("");
    setConfirmMaster("");
    setBusy(true);
    setError("");
    try {
      if (recoverMethod === "prf") {
        const output = await assertRecoveryPasskey(prfSaltHex);
        opened((await call("recover_complete", { method: "prf", output, newPassword: nextPassword }, [output])).account);
      } else {
        opened((await call("recover_complete", { method: "code", secret: typedCode, newPassword: nextPassword })).account);
      }
    } catch (refused) {
      setError(passkeyMessage(refused, T.prfUnsupported, said));
    } finally {
      setBusy(false);
    }
  };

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
              <button className="rp-btn" data-variant="ghost" type="button" onClick={() => { if (onBack) onBack(); else { setMode("signin"); setError(""); } }}>{T.backToSignIn}</button>
            </div>
            {cfProved ? (
              <div className="rp-panel rp-stack" data-testid="recovery-bind-session">
                <h2>{T.moveTitle}</h2>
                <p className="rp-muted rp-small">{T.moveBody}</p>
                <div className="rp-row-plain">
                  <button className="rp-btn" type="button" disabled={busy} onClick={() => void moveToSession()}>{T.moveSubmit}</button>
                  <a className="rp-link" href={ACCOUNT_SIGN_IN}>{T.goSignIn}</a>
                </div>
              </div>
            ) : null}
          </section>
          <form className="rp-panel rp-stack" data-testid="recovery-complete" onSubmit={(e) => void submitRecover(e)}>
            <h2>{T.recoverVaultTitle}</h2>
            <div className="rp-row-plain" role="radiogroup" aria-label={T.methodLabel}>
              <label className="rp-row-plain"><input type="radio" data-testid="recovery-method-passkey" name="recover-method" disabled={!canUsePasskey} checked={recoverMethod === "prf"} onChange={() => setRecoverMethod("prf")} />{T.methodPrf}</label>
              <label className="rp-row-plain"><input type="radio" data-testid="recovery-method-code" name="recover-method" checked={recoverMethod === "code"} onChange={() => setRecoverMethod("code")} />{T.methodCode}</label>
            </div>
            {recoverMethod === "code" ? (
              <label className="rp-field">
                {T.recoveryCode}
                <input type="password" autoComplete="off" data-testid="recovery-code-input" value={recoverCode} onChange={(e) => setRecoverCode(e.target.value)} />
              </label>
            ) : (
              <p className="rp-muted rp-small" data-testid="recovery-prf-note">{T.prfNote}</p>
            )}
            <label className="rp-field">{T.newMaster}<input type="password" autoComplete="new-password" value={newMaster} onChange={(e) => setNewMaster(e.target.value)} /></label>
            <label className="rp-field">{T.confirmMaster}<input type="password" autoComplete="new-password" value={confirmMaster} onChange={(e) => setConfirmMaster(e.target.value)} /></label>
            {confirmMaster !== "" && confirmMaster !== newMaster ? <p className="rp-faint rp-small">{S.mismatch}</p> : null}
            <button
              className="rp-btn"
              data-variant="primary"
              type="submit"
              data-testid={recoverMethod === "prf" ? "recovery-prf-submit" : "recovery-code-submit"}
              disabled={
                busy
                || !cfProved
                || (recoverMethod === "code" && recoverCode === "")
                || (recoverMethod === "prf" && prfSaltHex === "")
                || newMaster === ""
                || newMaster !== confirmMaster
              }
            >
              {recoverMethod === "prf" ? T.prfSubmit : T.recoverSubmit}
            </button>
          </form>
        </main>
      ) : (
        <main className="wd-start-main wd-split-start">
          <section className="rp-stack" data-testid="sign-in" data-state={session?.state}>
            <p className="rp-faint rp-small">{T.level1}</p>
            <h1>{T.title}</h1>
            <p className="rp-muted" role="status">{session ? T.states[session.state] : busy ? S.working : ""}</p>
            {session?.email ? <p className="rp-mono rp-break" data-testid="session-email">{session.email}</p> : null}
            {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
            <div className="rp-row-plain">
              {session?.state === "without_vault" ? <button className="rp-btn" data-variant="primary" type="button" onClick={onCreate}>{T.createLink}</button> : null}
              {session?.email ? null : <a className="rp-btn" data-variant="primary" data-testid="account-sign-in" href={ACCOUNT_SIGN_IN}>{T.goSignIn}</a>}
              {session?.email ? <a className="rp-link" href={ACCOUNT_SIGN_IN}>{T.notYou}</a> : <button className="rp-btn" data-variant="ghost" type="button" disabled={busy} onClick={() => void askSession()}>{S.retry}</button>}
            </div>
          </section>
          <form className="rp-panel rp-stack" data-testid="sign-in-open" onSubmit={(e) => void prove(e)}>
            <p className="rp-faint rp-small">{T.level2}</p>
            <h1>{T.openTitle}</h1>
            <p className="rp-muted">{T.locked}</p>
            {session?.syncAddress ? <p className="rp-mono rp-break" data-testid="found-address">{session.syncAddress}</p> : null}
            <label className="rp-field">{S.masterPassword}<input type="password" autoComplete="current-password" disabled={!session?.syncAddress} placeholder={session?.syncAddress ? "" : T.enterAfter} value={master} onChange={(e) => setMaster(e.target.value)} /></label>
            <div className="rp-row-plain">
              <button className="rp-btn" type="submit" disabled={busy || master === "" || !session?.syncAddress}>{busy && master === "" && session ? T.proving : T.unlock}</button>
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
