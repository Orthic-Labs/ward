// The new recovery code of a password reset. The core keeps it until the person confirms they saved it, so it is asked for
// after every unlock and recovery, and a reload cannot lose it. This is the only place it is shown.
import { useEffect, useState, type ReactNode } from "react";
import { O } from "../onboarding/copy";
import { copySecret } from "./clipboard";
import { COPY } from "./copy";
import { messageOf, useSession } from "./session";
import { WardMark } from "./WardChrome";

const T = O.signIn;

export default function RecoveryCodeGate({ children }: { children: ReactNode }) {
  const { call } = useSession();
  // `undefined` until the worker has answered, `null` when nothing is waiting.
  const [code, setCode] = useState<string | null>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // A failed question does not keep the vault shut: the code stays with the core and is asked for next time.
    call("recovery_code_pending", {}).then((reply) => setCode(reply.code), () => setCode(null));
  }, [call]);

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      await call("recovery_code_saved", {});
      setCode(null);
    } catch (refused) {
      setError(messageOf(refused));
    } finally {
      setBusy(false);
    }
  };

  if (code === null) return children;
  if (code === undefined) return <p className="rp-muted" role="status">{O.signUp.working}</p>;
  return (
    <div className="wd-start">
      <header className="wd-start-bar">
        <span className="rp-bar-brand"><WardMark /><span>{COPY.app}</span></span>
      </header>
      <main className="wd-start-main">
        <section className="rp-panel rp-stack wd-narrow" data-testid="recovery-rotated">
          <h1>{T.rotatedTitle}</h1>
          <p className="rp-muted">{T.rotatedBody}</p>
          <div className="rp-mono rp-break wd-code" data-testid="rotated-recovery-code">{code}</div>
          <div className="rp-row-plain">
            <button className="rp-btn" type="button" onClick={() => void copySecret(code)}>{O.signUp.copy}</button>
          </div>
          <label className="rp-row-plain">
            <input type="checkbox" data-testid="rotated-saved" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
            {T.rotatedSaved}
          </label>
          {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
          <button className="rp-btn" data-variant="primary" type="button" data-testid="rotated-open" disabled={!saved || busy} onClick={() => void confirm()}>{T.rotatedOpen}</button>
        </section>
      </main>
    </div>
  );
}
