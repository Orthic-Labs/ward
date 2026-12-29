import { useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { navLabel, type NavGroup } from "@rightkit/react-shell";
import { AppShell, Button, StatusRow } from "@rightkit/react-shell/react";
import { useStartupGate } from "@rightkit/onboarding";
import { getPlatform } from "@rightkit/platform-ui";
import { SettingsPanel, standardSections, type SettingsSection } from "@rightkit/settings-ui";
import "@rightkit/settings-ui/settings.css";
import { clipboard } from "./lib/clipboard";
import { errorText, itemsIn, kindLabel, syncSeverity, syncShownState, useDoctor, useVaultSession, ITEM_KINDS, type Collection, type ItemSummary } from "@rightkit/vault-ui";
import { doctorClient, KIND_NAMES, agents, sync, vault } from "./lib/clients";
import { legalDocuments, requiredDocumentsHash, requiredVersion } from "./lib/legal";
import { license, licensingEnabled, settings } from "./lib/services";
import { shell, shellBridge } from "./lib/shell";
import { restartForUpdate, updates } from "./lib/updates";
import Setup from "./Setup";
import { browsersCopy } from "./copy/browsers";
import { securityCopy } from "./copy/recovery";
import { COPY } from "./copy";
import BrowsersPanel from "./views/BrowsersPanel";
import SecuritySettings from "./views/SecuritySettings";
import Workspace from "./views/Workspace";
import { version } from "../package.json";

const N = COPY.nav;
const count = (n: number) => (n > 0 ? String(n) : undefined);

// Composition: which destinations exist and their order. The shell draws the fused sidebar, titlebar and active row.
function navFor(collections: readonly Collection[], items: readonly ItemSummary[], pending: number, conflicts: number): readonly NavGroup[] {
  return [
    { title: N.vaults, items: [
      { id: "all", label: N.all, badge: count(items.length) },
      ...collections.map((c) => ({ id: `vault:${c.id}`, label: c.name, badge: count(c.items) })),
    ] },
    { title: N.types, items: ITEM_KINDS.map((k) => ({ id: `kind:${k}`, label: kindLabel(k, KIND_NAMES), badge: count(itemsIn(items, `kind:${k}`).length) })) },
    { title: N.agents, items: [
      { id: "approvals", label: N.approvals, badge: count(pending) },
      { id: "principals", label: N.principals },
      { id: "workloads", label: N.workloads },
      { id: "activity", label: N.activity },
    ] },
    { title: N.sync, items: [
      { id: "sync", label: N.syncStatus, badge: count(conflicts) },
      { id: "devices", label: N.devices },
      { id: "recovery", label: N.recoveryBackup },
    ] },
    { title: N.tools, items: [
      { id: "health", label: N.health },
      { id: "migration", label: N.migration },
      { id: "trash", label: N.trash },
    ] },
  ];
}

export default function App() {
  const { phase, finish } = useStartupGate({ settings, licensingEnabled, requirements: { requiredVersion, requiredDocumentsHash } });
  const [active, setActive] = useState("all");
  const { reply: doctor, run: runDoctor } = useDoctor(doctorClient);
  const [quickOpen, setQuickOpen] = useState(false);
  const platform = getPlatform();

  // What the window holds, when it is read and when it is dropped, a copied secret included, is @rightkit/vault-ui's.
  // On a drop the app closes its overlay.
  const { status, phase: vaultScreen, activeCapture, collections, items, pending, syncStatus, error: vaultError, lockError: notice, refresh, lock, locked, dismissCapture } = useVaultSession({
    enabled: phase.kind === "app",
    vault,
    approvals: agents.approvals,
    syncStatus: sync.status,
    clipboard,
    onDrop: () => setQuickOpen(false),
  });
  const unlocked = status?.unlocked === true;
  // The system-wide shortcut (the app process's) opens the same search as the titlebar button.
  useEffect(() => {
    if (!shell) return;
    const stop = listen("ward://quick-access", () => setQuickOpen(true));
    return () => void stop.then((unlisten) => unlisten());
  }, []);
  // The list views search again when this changes identity, so it changes only with the items or the destination.
  const shownItems = useMemo(() => itemsIn(items, active), [items, active]);

  if (phase.kind === "loading") return <p className="p-4" data-testid="loading">{COPY.loading}</p>;
  if (phase.kind === "error") return <p className="p-4" role="alert" data-testid="startup-error">{errorText(phase.error)}</p>;
  if (phase.kind === "setup") return <Setup licensing={phase.licensing} onDone={finish} />;

  const openExternal = (url: string) => shell?.openExternal(url);
  const nav = navFor(collections, items, pending, syncStatus?.conflicts ?? 0);
  const syncState = syncShownState(syncStatus);
  return (
    <AppShell
      title={active === "settings" ? N.settings : navLabel(nav, active, COPY.app)}
      groups={nav}
      activeId={active}
      onNavigate={setActive}
      onOpenSettings={() => setActive("settings")}
      settingsActive={active === "settings"}
      sidebarResizable={{ storageKey: "ward.sidebar" }}
      wordmark={<span>{COPY.app}</span>}
      titlebarEnd={
        <div className="flex items-center gap-2">
          <span className="rp-tag" data-tone={unlocked ? "ok" : "idle"} data-testid="vault-state">{unlocked ? COPY.titlebar.unlocked : COPY.titlebar.locked}</span>
          <Button variant="ghost" size="sm" data-testid="quick-access" title={COPY.titlebar.quickAccessHint} disabled={!unlocked} onClick={() => setQuickOpen(true)}>{COPY.titlebar.quickAccess}</Button>
          <Button variant="secondary" size="sm" data-testid="lock" disabled={!unlocked} onClick={() => void lock()}>{COPY.titlebar.lock}</Button>
        </div>
      }
      statusFooter={
        <>
          <StatusRow tone={doctor ? "ok" : "idle"} label={COPY.status.engine} value={doctor ? COPY.status.engineRunning : COPY.status.engineValue} />
          <StatusRow tone={syncSeverity(syncStatus)} label={COPY.status.sync} value={syncState ? (COPY.sync.states as Record<string, string>)[syncState] ?? syncState : COPY.status.syncValue} />
          <StatusRow tone={pending > 0 ? "ok" : "idle"} label={COPY.status.agents} value={pending > 0 ? COPY.status.agentsWaiting(pending) : COPY.status.agentsValue} />
          <div className="rp-faint flex items-center justify-between px-2 text-xs">
            <span data-testid="platform">{platform}</span>
            <button
              type="button"
              data-testid="run-doctor"
              className="cursor-pointer border-0 bg-transparent p-0 underline"
              style={{ color: "inherit" }}
              onClick={() => void runDoctor()}
            >
              {COPY.status.check}
            </button>
            <span data-testid="doctor" className="sr-only">{doctor}</span>
          </div>
        </>
      }
      bridge={shellBridge}
      platform={platform}
    >
      <Workspace
        active={active}
        status={status}
        collections={collections}
        items={shownItems}
        allItems={items}
        phase={vaultScreen}
        activeCapture={activeCapture}
        onDismissCapture={dismissCapture}
        vaultError={vaultError}
        notice={notice}
        quickOpen={quickOpen}
        onQuickOpen={setQuickOpen}
        onRefresh={() => void refresh()}
        onLocked={locked}
        settings={
          <SettingsPanel
            backend={settings}
            sections={[
              {
                id: "security",
                label: securityCopy.sectionLabel,
                order: 50,
                keywords: ["biometric", "touch id", "windows hello", "password", "master password"],
                render: () => <SecuritySettings status={status} onChanged={() => void refresh()} onLocked={locked} />,
              } satisfies SettingsSection,
              {
                id: "browsers",
                label: browsersCopy.title,
                order: 55,
                keywords: ["extension", "chrome", "edge", "brave", "firefox", "autofill"],
                render: () => <BrowsersPanel />,
              } satisfies SettingsSection,
              ...standardSections({
                appearance: false,
                updates: { client: updates, currentVersion: version, onRestart: () => void restartForUpdate() },
                about: { appName: COPY.app, version, platform, openExternal },
                license: phase.licensing ? { client: license, openExternal } : false,
                legal: { documents: legalDocuments, openExternal },
              }),
            ]}
          />
        }
      />
    </AppShell>
  );
}
