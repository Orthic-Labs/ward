import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AppShell, Button, StatusRow } from "@rightkit/react-shell/react";
import type { BrowsePage, LockGuardLike, SyncTimerLike } from "@rightkit/vault-web";
import RevokedGate from "../enroll/RevokedGate";
import { signUpStore } from "../lib/signup-store";
import { O } from "../onboarding/copy";
import FirstRun from "../onboarding/FirstRun";
import GetApps from "../onboarding/GetApps";
import ImportPage from "../onboarding/ImportPage";
import SignIn from "../onboarding/SignIn";
import SignUpFlow from "../onboarding/SignUpFlow";
import Welcome from "../onboarding/Welcome";
import { COPY } from "./copy";
import DevicesPage from "./DevicesPage";
import RecoveryCodeGate from "./RecoveryCodeGate";
import { SessionProvider, useSession } from "./session";
import UnlockScreen from "./UnlockScreen";
import VaultScreen, { useItemPane } from "./VaultScreen";
import { AuthStage, IconPlus } from "./WardChrome";

const W = COPY.web;
const FOLDER = "folder:";

/** The front door for a browser with no vault: welcome, sign-up or sign-in. A setup under way is taken up again. */
function FrontDoor() {
  const { opened } = useSession();
  const [screen, setScreen] = useState<"welcome" | "create" | "signin">(() =>
    signUpStore.recoveryRedirect() || signUpStore.providerReturn() ? "signin" : signUpStore.pending() ? "create" : "welcome",
  );
  const done = useCallback(() => opened(undefined), [opened]);
  if (screen === "create") return <SignUpFlow onBack={() => setScreen("welcome")} onDone={done} />;
  if (screen === "signin") return <SignIn onCreate={() => setScreen("create")} />;
  return <Welcome onCreate={() => setScreen("create")} onHave={() => setScreen("signin")} />;
}

/** The unlocked vault: places in the sidebar, search and new item in the title bar. */
function Vault() {
  const { call, lock, syncAddress, rotationOwed } = useSession();
  const [place, setPlace] = useState("vault");
  const [query, setQuery] = useState("");
  const [folders, setFolders] = useState<BrowsePage["folders"]>([]);
  const [total, setTotal] = useState<number>();
  const pane = useItemPane(call);
  const { mode } = useSyncExternalStore(pane.subscribe, pane.getState);
  const onPage = useCallback((page: BrowsePage) => {
    setFolders(page.folders);
    setTotal(page.total);
  }, []);

  const inVault = place === "vault" || place.startsWith(FOLDER);
  const folder = place.startsWith(FOLDER) ? place.slice(FOLDER.length) : undefined;
  const go = (id: string) => {
    pane.close();
    if (id === "generator") {
      setPlace("vault");
      pane.generator();
    } else setPlace(id);
  };

  const groups = [
    { title: W.places, items: [{ id: "vault", label: W.vault, ...(total === undefined ? {} : { badge: String(total) }) }] },
    { title: W.folders, items: folders.map((f) => ({ id: `${FOLDER}${f.id}`, label: f.name, badge: String(f.count) })) },
    { title: W.tools, items: [
      { id: "generator", label: COPY.vault.generator },
      { id: "import", label: O.firstRun.importAction },
      { id: "devices", label: W.devicesTitle },
      { id: "apps", label: O.apps.nav },
    ] },
  ];
  const titles: Record<string, string> = { vault: W.vault, import: O.firstRun.importAction, devices: W.devicesTitle, apps: O.apps.nav, sync_setup: W.cloudflare, sync_upgrade: W.cloudflare };
  const title = folder === undefined ? titles[place] : folders.find((f) => f.id === folder)?.name;

  return (
    <AppShell
      title={title ?? W.vault}
      groups={groups}
      activeId={mode.kind === "generator" ? "generator" : place}
      onNavigate={go}
      wordmark={<span className="wd-wordmark">WA<b>RD</b></span>}
      titlebarEnd={
        <div className="wd-titlebar">
          {inVault ? (
            <input className="wd-search" type="search" data-testid="vault-search" placeholder={W.search} aria-label={COPY.vault.search} value={query} onChange={(e) => { pane.clearError(); setQuery(e.target.value); }} autoComplete="off" />
          ) : null}
          <Button variant="ghost" size="sm" data-testid="lock" onClick={() => lock()}>{COPY.titlebar.lock}</Button>
          <Button size="sm" data-testid="new-item" onClick={() => { if (!inVault) setPlace("vault"); pane.create(); }}>
            <IconPlus className="rp-ico-sm" />
            {W.newItem}
          </Button>
        </div>
      }
      statusFooter={
        <>
          <StatusRow tone="idle" label={W.vault} value={COPY.titlebar.unlocked} />
          <StatusRow tone="idle" label={W.cloudflare} value={syncAddress === null ? W.notConnected : W.connected} />
          {rotationOwed ? <p className="rp-notice" data-tone="bad" role="status">{W.rotationOwed}</p> : null}
        </>
      }
    >
      {inVault ? (
        <VaultScreen pane={pane} query={query} folder={folder} onPage={onPage} emptyIntro={query === "" ? <FirstRun onApps={() => setPlace("apps")} onImport={() => setPlace("import")} /> : undefined} />
      ) : (
        <div className="wd-page">
          {place === "devices" ? <DevicesPage onTurnOnSync={() => setPlace("sync_setup")} onUpgradeWorker={() => setPlace("sync_upgrade")} /> : null}
          {place === "apps" ? <GetApps /> : null}
          {place === "import" ? <ImportPage onBack={() => setPlace("vault")} /> : null}
          {place === "sync_setup" ? <SignUpFlow turnOnSync onDone={() => setPlace("vault")} /> : null}
          {place === "sync_upgrade" ? <SignUpFlow upgradeWorker onDone={() => setPlace("vault")} /> : null}
        </div>
      )}
    </AppShell>
  );
}

function Screens() {
  const { phase } = useSession();
  // Sign-up outlives a lock and the trip to Cloudflare: it is taken up again where it was.
  const [returning] = useState(() => signUpStore.takesOver(signUpStore.redirect() !== undefined, false));
  const [settled, setSettled] = useState(false);
  const [recovering, setRecovering] = useState(() => signUpStore.recoveryRedirect() !== undefined);
  const settle = useCallback(() => setSettled(true), []);
  // Recovery ends when the vault opens: the next lock asks for the master password again.
  useEffect(() => { if (phase === "unlocked") setRecovering(false); }, [phase]);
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
        <p className="rp-notice" data-tone="bad" role="alert">{W.unsupported}</p>
      </AuthStage>
    );
  }
  if (phase === "unenrolled") return <FrontDoor />;
  if (!settled && (returning || signUpStore.takesOver(false, phase === "unlocked"))) return <SignUpFlow onDone={settle} />;
  if (phase === "locked") {
    if (recovering) return <SignIn initialMode="recover" onBack={() => setRecovering(false)} onCreate={() => setRecovering(false)} />;
    return <UnlockScreen onRecover={() => setRecovering(true)} />;
  }
  return <RecoveryCodeGate><Vault /></RecoveryCodeGate>;
}

export default function App({ guard, timer }: { guard: LockGuardLike; timer: SyncTimerLike }) {
  return <SessionProvider guard={guard} timer={timer}><RevokedGate><Screens /></RevokedGate></SessionProvider>;
}
