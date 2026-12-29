import { useEffect, useState } from "react";
import { PRF_UNLOCK_WIRED } from "../enroll/config";
import { useSession } from "../ui/session";
import { CLOUDFLARE_SETUP_WIRED, WEB_IMPORT_WIRED } from "./config";
import { O } from "./copy";

const F = O.firstRun;

/**
 * What is left to do after sign-up, shown above the vault while it is still empty. Only steps this build can carry out
 * are listed. Hiding it lasts until the page is reloaded: nothing about it is stored.
 */
export default function FirstRun({
  onSync,
  onApps,
  onImport,
  onPasskey,
}: {
  onSync: () => void;
  onApps: () => void;
  onImport: () => void;
  onPasskey: () => void;
}) {
  const { call, phase } = useSession();
  const [hidden, setHidden] = useState(false);
  const [syncOrigin, setSyncOrigin] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (!CLOUDFLARE_SETUP_WIRED || phase !== "unlocked") return;
    let active = true;
    void call("sync.get_origin", {})
      .then((res) => { if (active) setSyncOrigin(res.origin); })
      .catch(() => { if (active) setSyncOrigin(null); });
    return () => { active = false; };
  }, [call, phase]);

  if (hidden) return null;
  const showTurnOnSync = CLOUDFLARE_SETUP_WIRED && syncOrigin === null;
  return (
    <section className="rp-firstrun" aria-label={F.title} data-testid="first-run">
      <div className="rp-firstrun-head">
        <div>
          <h2>{F.title}</h2>
          <p className="rp-muted rp-small">{F.body}</p>
        </div>
        <button className="rp-btn rp-btn-sm" data-variant="ghost" onClick={() => setHidden(true)}>{F.dismiss}</button>
      </div>
      <div className="rp-cards">
        {showTurnOnSync ? (
          <div className="rp-card">
            <h3 className="rp-h3">{F.syncTitle}</h3>
            <p className="rp-muted rp-small rp-grow">{F.syncBody}</p>
            <button
              className="rp-btn rp-btn-sm"
              data-variant="primary"
              data-testid="first-run-sync"
              onClick={onSync}
            >
              {F.syncAction}
            </button>
          </div>
        ) : null}
        {WEB_IMPORT_WIRED ? (
          <div className="rp-card">
            <h3 className="rp-h3">{F.importTitle}</h3>
            <p className="rp-muted rp-small rp-grow">{F.importBody}</p>
            <button className="rp-btn rp-btn-sm" data-variant={showTurnOnSync ? undefined : "primary"} data-testid="first-run-import" onClick={onImport}>{F.importAction}</button>
          </div>
        ) : null}
        <div className="rp-card">
          <h3 className="rp-h3">{F.appsTitle}</h3>
          <p className="rp-muted rp-small rp-grow">{F.appsBody}</p>
          <button className="rp-btn rp-btn-sm" data-variant={showTurnOnSync || WEB_IMPORT_WIRED ? undefined : "primary"} data-testid="first-run-apps" onClick={onApps}>{F.appsAction}</button>
        </div>
        {PRF_UNLOCK_WIRED ? (
          <div className="rp-card">
            <h3 className="rp-h3">{F.passkeyTitle}</h3>
            <p className="rp-muted rp-small rp-grow">{F.passkeyBody}</p>
            <button className="rp-btn rp-btn-sm" data-testid="first-run-passkey" onClick={onPasskey}>{F.passkeyAction}</button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
