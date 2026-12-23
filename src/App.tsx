import { useCallback, useEffect, useMemo, useState } from "react";
import type { NavGroup } from "@rightkit/react-shell";
import { AppShell, Button, StatusRow } from "@rightkit/react-shell/react";
import type { PersistedOnboardingState } from "@rightkit/onboarding";
import { relaunch } from "@tauri-apps/plugin-process";
import { SettingsPanel, standardSections, type SettingsSection } from "@rightkit/settings-ui";
import "@rightkit/settings-ui/settings.css";
import { clearIfOurs } from "./lib/clipboard";
import { itemsIn, kindLabel, syncSeverity, useVaultSession, ITEM_KINDS, type Collection, type ItemSummary } from "@rightkit/vault-ui";
import { engineDoctor, KIND_NAMES, agents, sync, vault } from "./lib/clients";
import { legalDocuments } from "./lib/legal";
import { detectPlatform } from "./lib/platform";
import { license, licensingEnabled, settings } from "./lib/services";
import { errorText } from "./lib/session";
import { shell, shellBridge } from "./lib/shell";
import { updates } from "./lib/updates";
import Setup, { setupComplete } from "./Setup";
import { browsersCopy } from "./copy/browsers";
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
    { title: N.types, items: ITEM_KINDS.map((k) => ({ id: `kind:${k}`, label: kindLabel(k, KIND_NAMES), badge: count(items.filter((i) => i.kind === k).length) })) },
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

function titleFor(nav: readonly NavGroup[], id: string): string {
  for (const g of nav) for (const i of g.items) if (i.id === id) return i.label;
  return COPY.app;
}

type Phase = { kind: "loading" } | { kind: "setup" | "app"; licensing: boolean } | { kind: "error"; message: string };

export default function App() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [active, setActive] = useState("all");
  const [doctor, setDoctor] = useState<string>("");
  const [quickOpen, setQuickOpen] = useState(false);
  const platform = detectPlatform();

  // What the window holds, when it is read and when it is dropped is @rightkit/vault-ui's. On a drop the app closes its
  // overlay and takes a secret this window copied off the clipboard (if still there).
  const onDrop = useCallback(() => {
    setQuickOpen(false);
    void clearIfOurs();
  }, []);
  const { status, collections, items, captures, pending, syncStatus, error: vaultError, lockError: notice, refresh, lock, locked, dismissCapture } = useVaultSession({
    enabled: phase.kind === "app",
    vault,
    approvals: agents.approvals,
    syncStatus: sync.status,
    onDrop,
  });
  const unlocked = status?.unlocked === true;
  // The list views search again when this changes identity, so it changes only with the items or the destination.
  const shownItems = useMemo(() => itemsIn(items, active), [items, active]);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const licensing = await licensingEnabled();
        const state = (await settings.load()).values["onboarding.state"] as PersistedOnboardingState | undefined;
        if (live) setPhase({ kind: setupComplete(state, licensing) ? "app" : "setup", licensing });
      } catch (e) {
        if (live) setPhase({ kind: "error", message: errorText(e) });
      }
    })();
    return () => { live = false; };
  }, []);

  if (phase.kind === "loading") return <p className="p-4" data-testid="loading">Loading…</p>;
  if (phase.kind === "error") return <p className="p-4" role="alert" data-testid="startup-error">{phase.message}</p>;
  if (phase.kind === "setup") return <Setup licensing={phase.licensing} onDone={() => setPhase({ kind: "app", licensing: phase.licensing })} />;

  const openExternal = (url: string) => shell?.openExternal(url);
  const nav = navFor(collections, items, pending, syncStatus?.conflicts ?? 0);
  return (
    <AppShell
      title={active === "settings" ? "Settings" : titleFor(nav, active)}
      groups={nav}
      activeId={active}
      onNavigate={setActive}
      onOpenSettings={() => setActive("settings")}
      settingsActive={active === "settings"}
      sidebarResizable={{ storageKey: "rightpass.sidebar" }}
      wordmark={<span><span style={{ color: "var(--rk-accent)" }}>Right</span>Pass</span>}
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
          <StatusRow tone={syncSeverity(syncStatus)} label={COPY.status.sync} value={syncStatus && syncStatus.state !== "off" ? (COPY.sync.states as Record<string, string>)[syncStatus.state] ?? syncStatus.state : COPY.status.syncValue} />
          <StatusRow tone={pending > 0 ? "ok" : "idle"} label={COPY.status.agents} value={pending > 0 ? COPY.status.agentsWaiting(pending) : COPY.status.agentsValue} />
          <div className="rp-faint flex items-center justify-between px-2 text-xs">
            <span data-testid="platform">{platform}</span>
            <button
              type="button"
              data-testid="run-doctor"
              className="cursor-pointer border-0 bg-transparent p-0 underline"
              style={{ color: "inherit" }}
              onClick={async () => setDoctor(await engineDoctor())}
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
        captures={captures}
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
                label: COPY.security.sectionLabel,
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
                updates: { client: updates, currentVersion: version, onRestart: () => void relaunch() },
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
