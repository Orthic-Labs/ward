import { useState } from "react";
import { runSyncPass } from "@rightkit/vault-web";
import { VAULT_WEB_COPY } from "../copy/vault-web";
import { revocation } from "../enroll/revocation";
import { messageOf, useSession } from "./session";

const T = VAULT_WEB_COPY.sync;

/**
 * One sync pass on demand. The worker refuses while a pass runs and after a rollback until the vault is relocked. The
 * roster a pass verified is checked first: a revocation in it marks, wipes and locks this browser. A `self_revoked`
 * status locks, and a contradicted answer is discarded with a notice. A 401 or 403 from the server also locks, and wipes
 * nothing. No answer is a failed sync and locks nothing. An `ok` pass is reported as finished unless its roster could not
 * be checked.
 */
export default function SyncPanel() {
  const { call, phase, lock } = useSession();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const run = async () => {
    setBusy(true);
    setDone(false);
    setError("");
    try {
      // The order and what each answer means are the package's; this maps the outcome to wording.
      const outcome = await runSyncPass({
        pass: () => call("sync.pass", {}),
        revocation,
        lock: (why) => lock(why === "revoked" ? T.revoked : T.signInRefused),
      });
      if (outcome === "done") setDone(true);
      else if (outcome === "contradicted") setError(T.contradicts);
      else if (outcome === "rollback") setError(T.rollback);
      else if (outcome === "failed") setError(T.failed);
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
