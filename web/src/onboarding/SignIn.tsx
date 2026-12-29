import { useState, type FormEvent } from "react";
import { COPY } from "../ui/copy";
import { VaultCallError } from "@rightkit/vault-web";
import { messageOf, useSession } from "../ui/session";
import { WardMark } from "../ui/WardChrome";
import { O } from "./copy";

const T = O.signIn;
// The account and proof refusals are fixed sentences of our own from the core; show them as they are.
const said = (error: unknown): string =>
  error instanceof VaultCallError && ["sign_in", "throttled", "sync", "invalid", "conflict"].includes(error.code) ? error.message : messageOf(error);
const S = O.signUp;

/** W4: two levels. The account finds the vault; opening it on a new browser waits for the Worker proof client. */
export default function SignIn({ onCreate }: { onCreate: () => void }) {
  const { call } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [found, setFound] = useState<{ syncAddress: string | null }>();
  const [master, setMaster] = useState("");
  const [proven, setProven] = useState(false);

  const prove = async (e: FormEvent) => {
    e.preventDefault();
    const typed = master;
    setMaster("");
    setBusy(true);
    setError("");
    try {
      await call("sign_in_prove", { password: typed });
      setProven(true);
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
    try {
      setFound(await call("sign_in", { email, password: typed, totp }));
    } catch (refused) {
      setError(said(refused));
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
      <main className="wd-start-main wd-split-start">
        <form className="rp-stack" data-testid="sign-in" onSubmit={(e) => void submit(e)}>
          <p className="rp-faint rp-small">{T.level1}</p>
          <h1>{T.title}</h1>
          {[T.google, T.apple, T.cloudflare].map((label) => <button key={label} className="rp-btn rp-btn-full" type="button" disabled>{label}</button>)}
          <p className="rp-faint rp-small">{T.providersSoon}</p>
          <p className="rp-muted rp-small">{T.orEmail}</p>
          <label className="rp-field">{S.email}<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="rp-field">{S.accountPassword}<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <label className="rp-field">{S.totp}<input inputMode="numeric" autoComplete="one-time-code" value={totp} onChange={(e) => setTotp(e.target.value)} /></label>
          {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
          <div className="rp-row-plain">
            <button className="rp-btn" data-variant="primary" type="submit" disabled={busy || email === "" || password === ""}>{T.continue}</button>
            <span className="rp-faint rp-small">{T.different}</span>
          </div>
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
          {proven ? <p className="rp-notice" role="status" data-testid="sign-in-proven">{T.unavailable}</p> : null}
          <p className="rp-faint rp-small">{T.lost}</p>
        </form>
      </main>
    </div>
  );
}
