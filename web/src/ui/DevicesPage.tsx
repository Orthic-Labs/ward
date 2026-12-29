import { COPY } from "./copy";
import { PRF_UNLOCK_WIRED } from "../enroll/config";
import PrfPanel from "../enroll/PrfPanel";
import SyncPanel from "./SyncPanel";
import { useSession } from "./session";

/** What this browser is, its sync, and passkey unlock once a build has it. It shows no key and no fingerprint. */
export default function DevicesPage({ onTurnOnSync }: { onTurnOnSync?: () => void }) {
  const { account } = useSession();
  return (
    <section className="rp-devices-wrap" data-testid="devices-page">
      <div className="rp-auth-head">
        <h1>{COPY.web.devicesTitle}</h1>
        <p className="rp-muted">{COPY.web.devicesBody}</p>
      </div>
      <div className="rp-panel rp-stack">
        <div className="rp-kit-row"><div className="rp-muted rp-small">{COPY.web.thisBrowser}</div><div>{COPY.web.sessionNote}</div></div>
        {account ? (
          <>
            <hr className="rp-divider" />
            <div className="rp-kit-row"><div className="rp-muted rp-small">{COPY.web.accountId}</div><div className="rp-kit-value">{account}</div></div>
          </>
        ) : null}
      </div>
      <SyncPanel onTurnOnSync={onTurnOnSync} />
      {PRF_UNLOCK_WIRED ? <PrfPanel /> : null}
    </section>
  );
}
