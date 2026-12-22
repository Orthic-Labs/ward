import { useState } from "react";
import { VAULT_WEB_COPY } from "../copy/vault-web";
import { messageOf, useSession } from "./session";

const T = VAULT_WEB_COPY.sync;

/** One sync pass on demand. The worker refuses while a pass runs and after a rollback until the vault is relocked. */
export default function SyncPanel() {
  const { call, phase } = useSession();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const run = async () => {
    setBusy(true);
    setDone(false);
    setError("");
    try {
      await call("sync.pass", {});
      setDone(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rp-panel rp-stack" data-testid="sync-panel" aria-labelledby="sync-title">
      <h2 id="sync-title">{T.title}</h2>
      <p className="rp-muted">{T.body}</p>
      <div className="rp-row-plain">
        <button className="rp-btn" data-variant="primary" data-testid="sync-run" disabled={busy || phase !== "unlocked"} onClick={() => void run()}>
          {T.run}
        </button>
      </div>
      {busy ? <p className="rp-muted" role="status" data-testid="sync-running">{T.running}</p> : null}
      {done ? <p className="rp-muted" role="status" data-testid="sync-done">{T.done}</p> : null}
      {error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="sync-error">{error}</p> : null}
    </section>
  );
}
