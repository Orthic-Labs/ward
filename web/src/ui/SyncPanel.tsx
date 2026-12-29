import { useEffect, useState, useSyncExternalStore } from "react";
import { createSyncPass } from "@rightkit/vault-web";
import { VAULT_WEB_COPY } from "../copy/vault-web";
import { revocation } from "../enroll/revocation";
import { CLOUDFLARE_SETUP_WIRED } from "../onboarding/config";
import { O } from "../onboarding/copy";
import { messageOf, useSession } from "./session";

const T = VAULT_WEB_COPY.sync;
const C = O.cloudflare;

/**
 * One sync pass on demand. The order of a pass and what its answer means are the package's (`createSyncPass`); this draws
 * it and words the outcome. When Cloudflare setup is wired and no sync origin is configured yet, offers "Turn on sync".
 */
export default function SyncPanel({ onTurnOnSync }: { onTurnOnSync?: () => void }) {
  const { call, phase, lock } = useSession();
  const [syncOrigin, setSyncOrigin] = useState<string | null | undefined>(undefined);
  const [sync] = useState(() =>
    createSyncPass({
      call,
      revocation,
      lock: (why) => lock(why === "revoked" ? T.revoked : T.signInRefused),
      describe: messageOf,
    }),
  );

  useEffect(() => {
    if (phase !== "unlocked") return;
    let active = true;
    void call("sync.get_origin", {})
      .then((res) => { if (active) setSyncOrigin(res.origin); })
      .catch(() => { if (active) setSyncOrigin(null); });
    return () => { active = false; };
  }, [call, phase]);

  const { busy, outcome, error: thrown } = useSyncExternalStore(sync.subscribe, sync.getState);
  const error = thrown || (outcome === "contradicted" ? T.contradicts : outcome === "rollback" ? T.rollback : outcome === "failed" ? T.failed : "");
  const showTurnOnSync = CLOUDFLARE_SETUP_WIRED && phase === "unlocked" && syncOrigin === null;

  return (
    <section className="rp-panel rp-stack" data-testid="sync-panel" aria-labelledby="sync-title">
      <h2 id="sync-title">{T.title}</h2>
      <p className="rp-muted">{showTurnOnSync ? C.turnOnSyncBody : T.body}</p>
      <div className="rp-row-plain">
        {showTurnOnSync ? (
          <button
            className="rp-btn"
            data-variant="primary"
            data-testid="turn-on-sync"
            onClick={() => {
              if (onTurnOnSync) onTurnOnSync();
              else window.location.assign("/setup/");
            }}
          >
            {C.turnOnSyncAction}
          </button>
        ) : (
          <button className="rp-btn" data-variant="primary" data-testid="sync-run" disabled={busy || phase !== "unlocked"} onClick={() => void sync.run()}>
            {T.run}
          </button>
        )}
      </div>
      {busy ? <p className="rp-muted" role="status" data-testid="sync-running">{T.running}</p> : null}
      {outcome === "done" ? <p className="rp-muted" role="status" data-testid="sync-done">{T.done}</p> : null}
      {error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="sync-error">{error}</p> : null}
    </section>
  );
}
