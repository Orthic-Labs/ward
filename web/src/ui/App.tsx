import { useState } from "react";
import EnrollScreen from "../enroll/EnrollScreen";
import RevokedGate from "../enroll/RevokedGate";
import { O } from "../onboarding/copy";
import FirstRun from "../onboarding/FirstRun";
import GetApps from "../onboarding/GetApps";
import ImportPage from "../onboarding/ImportPage";
import SignUpFlow from "../onboarding/SignUpFlow";
import { COPY } from "./copy";
import DevicesPage from "./DevicesPage";
import { SessionProvider, useSession } from "./session";
import UnlockScreen from "./UnlockScreen";
import VaultScreen from "./VaultScreen";
import { AuthStage, IconLock, WardMark } from "./WardChrome";

function Shell() {
  const { phase, lock } = useSession();
  const [page, setPage] = useState<"vault" | "devices" | "apps" | "import" | "sync_setup">("vault");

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
            <button className="rp-btn" data-variant="ghost" data-testid="nav-apps" aria-current={page === "apps"} onClick={() => setPage("apps")}>{O.apps.nav}</button>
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
      <main className="rp-main">
        {page === "vault" ? (
          <VaultScreen
            emptyIntro={
              <FirstRun
                onSync={() => setPage("sync_setup")}
                onApps={() => setPage("apps")}
                onImport={() => setPage("import")}
                onPasskey={() => setPage("devices")}
              />
            }
          />
        ) : null}
        {page === "devices" ? <DevicesPage onTurnOnSync={() => setPage("sync_setup")} /> : null}
        {page === "apps" ? <GetApps /> : null}
        {page === "import" ? <ImportPage onBack={() => setPage("vault")} /> : null}
        {page === "sync_setup" ? <SignUpFlow existingVault onDone={() => setPage("vault")} /> : null}
      </main>
    </div>
  );
}

export default function App() {
  return <SessionProvider><RevokedGate><Shell /></RevokedGate></SessionProvider>;
}
