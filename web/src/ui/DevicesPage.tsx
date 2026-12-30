import { O } from "../onboarding/copy";
import { COPY } from "./copy";
import { useSession } from "./session";

const T = COPY.web;

/** What this browser is and whether it syncs. It shows no key and no fingerprint. */
export default function DevicesPage({ onTurnOnSync, onUpgradeWorker }: { onTurnOnSync: () => void; onUpgradeWorker: () => void }) {
  const { account, syncAddress } = useSession();
  return (
    <section className="rp-devices-wrap" data-testid="devices-page">
      <div className="rp-auth-head">
        <h1>{T.devicesTitle}</h1>
        <p className="rp-muted">{T.devicesBody}</p>
      </div>
      <div className="rp-panel rp-stack">
        <div className="rp-kit-row"><div className="rp-muted rp-small">{T.thisBrowser}</div><div>{T.sessionNote}</div></div>
        {account ? (
          <>
            <hr className="rp-divider" />
            <div className="rp-kit-row"><div className="rp-muted rp-small">{T.accountId}</div><div className="rp-kit-value">{account}</div></div>
          </>
        ) : null}
        <hr className="rp-divider" />
        {syncAddress ? (
          <div className="rp-row-plain">
            <div className="rp-kit-row rp-grow"><div className="rp-muted rp-small">{T.sync}</div><div className="rp-kit-value rp-break">{syncAddress}</div></div>
            <button className="rp-btn" data-testid="upgrade-worker" onClick={onUpgradeWorker}>{O.signIn.upgradeWorker}</button>
          </div>
        ) : (
          <div className="rp-row-plain">
            <span className="rp-grow">{T.syncOff}</span>
            <button className="rp-btn" data-testid="turn-on-sync" onClick={onTurnOnSync}>{O.signUp.connect}</button>
          </div>
        )}
      </div>
    </section>
  );
}
