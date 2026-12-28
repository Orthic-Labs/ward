import { useState } from "react";
import EnrollScreen from "../enroll/EnrollScreen";
import RevokedGate from "../enroll/RevokedGate";
import { COPY } from "./copy";
import DevicesPage from "./DevicesPage";
import { SessionProvider, useSession } from "./session";
import UnlockScreen from "./UnlockScreen";
import VaultScreen from "./VaultScreen";
import { AuthStage, IconLock, WardMark } from "./WardChrome";

function Shell() {
  const { phase, lock } = useSession();
  const [page, setPage] = useState<"vault" | "devices">("vault");

  if (phase === "loading") {
    return (
      <AuthStage>
        <p className="rp-muted" role="status">Starting encrypted vault…</p>
      </AuthStage>
    );
  }
  if (phase === "unsupported") {
    return (
      <AuthStage>
        <h1>{COPY.app}</h1>
        <p className="rp-notice" data-tone="bad" role="alert">{COPY.web.unsupported}</p>
      </AuthStage>
    );
  }
  if (phase === "unenrolled") return <EnrollScreen />;
  if (phase === "locked") return <UnlockScreen creating={false} />;

  return (
    <div className="rp-app">
      <header className="rp-bar">
        <div className="rp-bar-inner">
          <div className="rp-bar-brand">
            <WardMark />
            <span>{COPY.app}</span>
          </div>
          <nav className="rp-nav" aria-label={COPY.app}>
            <button className="rp-btn" data-variant="ghost" aria-current={page === "vault"} onClick={() => setPage("vault")}>{COPY.nav.all}</button>
            <button className="rp-btn" data-variant="ghost" aria-current={page === "devices"} onClick={() => setPage("devices")}>{COPY.web.devicesTitle}</button>
          </nav>
          <span className="rp-grow" />
          <span className="rp-tag" data-testid="lock-state">
            <span className="rp-status-dot" aria-hidden="true" />
            {COPY.titlebar.unlocked}
          </span>
          <button className="rp-btn rp-btn-sm" data-testid="lock" onClick={() => lock()}>
            <IconLock className="rp-ico-sm" />
            {COPY.titlebar.lock}
          </button>
        </div>
      </header>
      <main className="rp-main">{page === "vault" ? <VaultScreen /> : <DevicesPage />}</main>
    </div>
  );
}

export default function App() {
  return <SessionProvider><RevokedGate><Shell /></RevokedGate></SessionProvider>;
}
