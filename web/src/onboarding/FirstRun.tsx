import { useState } from "react";
import { O } from "./copy";

const F = O.firstRun;

/** What is left to do, shown above the vault while it is still empty. Hiding it lasts until the page is reloaded. */
export default function FirstRun({ onApps, onImport }: { onApps: () => void; onImport: () => void }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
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
        <div className="rp-card">
          <h3 className="rp-h3">{F.importTitle}</h3>
          <p className="rp-muted rp-small rp-grow">{F.importBody}</p>
          <button className="rp-btn rp-btn-sm" data-variant="primary" data-testid="first-run-import" onClick={onImport}>{F.importAction}</button>
        </div>
        <div className="rp-card">
          <h3 className="rp-h3">{F.appsTitle}</h3>
          <p className="rp-muted rp-small rp-grow">{F.appsBody}</p>
          <button className="rp-btn rp-btn-sm" data-testid="first-run-apps" onClick={onApps}>{F.appsAction}</button>
        </div>
      </div>
    </section>
  );
}
