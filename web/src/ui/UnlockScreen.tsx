import { useState, type FormEvent } from "react";
import { COPY } from "./copy";
import { messageOf, useSession } from "./session";
import { AuthStage, IconShieldCheck } from "./WardChrome";

const T = COPY.unlock;

/** Open the vault this browser holds. The master password goes to the vault worker and is dropped here. */
export default function UnlockScreen() {
  const { notice, unlock } = useSession();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const typed = password;
    setPassword("");
    setBusy(true);
    setError("");
    try {
      await unlock(typed);
    } catch (refused) {
      setError(messageOf(refused));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthStage footer={<><IconShieldCheck /><span>{COPY.web.sessionNote}</span></>}>
      <form className="rp-stack" data-testid="unlock-view" onSubmit={(e) => void submit(e)}>
        <div className="rp-auth-head">
          <h1>{T.unlockTitle}</h1>
          <p className="rp-muted">{T.unlockBody}</p>
        </div>
        {notice ? <p className="rp-notice" role="status">{notice}</p> : null}
        <label className="rp-field">{T.password}
          <input data-testid="unlock-password" type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="unlock-error">{error}</p> : null}
        <button className="rp-btn rp-btn-full" data-variant="primary" type="submit" data-testid="unlock-submit" disabled={busy || password === ""}>{T.unlock}</button>
        <p className="rp-faint rp-small">{T.review}</p>
      </form>
    </AuthStage>
  );
}
