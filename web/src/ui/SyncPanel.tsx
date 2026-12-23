import { useState, useSyncExternalStore } from "react";
import { createSyncPass } from "@rightkit/vault-web";
import { VAULT_WEB_COPY } from "../copy/vault-web";
import { revocation } from "../enroll/revocation";
import { messageOf, useSession } from "./session";

const T = VAULT_WEB_COPY.sync;

/**
 * One sync pass on demand. The order of a pass and what its answer means are the package's (`createSyncPass`); this draws
 * it and words the outcome.
 */
export default function SyncPanel() {
  const { call, phase, lock } = useSession();
  const [sync] = useState(() =>
    createSyncPass({
      pass: () => call("sync.pass", {}),
      revocation,
      lock: (why) => lock(why === "revoked" ? T.revoked : T.signInRefused),
      describe: messageOf,
    }),
  );
  const { busy, outcome, error: thrown } = useSyncExternalStore(sync.subscribe, sync.getState);
  const error = thrown || (outcome === "contradicted" ? T.contradicts : outcome === "rollback" ? T.rollback : outcome === "failed" ? T.failed : "");

  return (
    <section className="rp-panel rp-stack" data-testid="sync-panel" aria-labelledby="sync-title">
      <h2 id="sync-title">{T.title}</h2>
      <p className="rp-muted">{T.body}</p>
      <div className="rp-row-plain">
        <button className="rp-btn" data-variant="primary" data-testid="sync-run" disabled={busy || phase !== "unlocked"} onClick={() => void sync.run()}>
          {T.run}
        </button>
      </div>
      {busy ? <p className="rp-muted" role="status" data-testid="sync-running">{T.running}</p> : null}
      {outcome === "done" ? <p className="rp-muted" role="status" data-testid="sync-done">{T.done}</p> : null}
      {error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="sync-error">{error}</p> : null}
    </section>
  );
}
