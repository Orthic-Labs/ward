import { useState } from "react";
import { syncRefusal } from "@rightkit/vault-web";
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
      const { status, serverRefused, roster } = await call("sync.pass", {});
      const checked = await revocation.reconcilePass(roster, () => lock(T.revoked));
      if (checked === "revoked") return;
      const refusal = syncRefusal({ status, serverRefused });
      if (refusal === "self_revoked") {
        lock(T.revoked);
      } else if (refusal === "server_contradicts_roster") {
        setError(T.contradicts);
      } else if (refusal === "auth") {
        // A refused pass verifies no roster, so there is none to re-read and this ends "unverified".
        await revocation.serverSaysRevoked(
          () => Promise.reject(new Error("roster unavailable")),
          () => lock(T.signInRefused),
        );
      } else if (status["code"] === "ok" && checked !== "unverified") {
        setDone(true);
      } else {
        setError(status["code"] === "rollback" ? T.rollback : T.failed);
      }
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
