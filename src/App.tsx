import { useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { navLabel, type NavGroup } from "@rightkit/react-shell";
import { AppShell, Button, Notice, Select, StatusRow } from "@rightkit/react-shell/react";
import { useStartupGate } from "@rightkit/onboarding";
import { formatChord, formatUnixDateTime, getPlatform } from "@rightkit/platform-ui";
import { SettingsPanel, standardSections, type SettingsSection } from "@rightkit/settings-ui";
import "@rightkit/settings-ui/settings.css";
import { clipboard } from "./lib/clipboard";
import { errorText, itemsIn, kindLabel, syncIssues, syncSeverity, useDoctor, useVaultSession, ITEM_KINDS, type Collection, type ItemSummary, type SyncCheck, type SyncStatus } from "@rightkit/vault-ui";
import { defaults, doctorClient, KIND_NAMES, agents, sync, vault } from "./lib/clients";
import { legalDocuments, requiredDocumentsHash, requiredVersion } from "./lib/legal";
import { license, licensingEnabled, settings } from "./lib/services";
import { shell, shellBridge } from "./lib/shell";
import { usePresence } from "./lib/presence";
import { useShortcut } from "./lib/shortcut";
import { restartForUpdate, updates } from "./lib/updates";
import Setup from "./Setup";
import { browsersCopy } from "./copy/browsers";
import { securityCopy } from "./copy/recovery";
import { COPY } from "./copy";
import BrowsersPanel from "./views/BrowsersPanel";
import MigrationView from "./views/MigrationView";
import RecoveryView from "./views/RecoveryView";
import SecuritySettings from "./views/SecuritySettings";
import { useUnsaved } from "./lib/unsaved";
import Workspace, { QUICK_ACCESS_CHORD } from "./views/Workspace";
import { version } from "../package.json";

const N = COPY.nav;
// Ward shows no green: what is well is shown in the quiet tone, and only trouble has a colour.
const count = (n: number) => (n > 0 ? String(n) : undefined);

// Composition: the sidebar is a short list of places. What a place holds is a row of tabs above its one list or page.
// The shell draws the fused sidebar, titlebar and active row.
function navFor(collections: readonly Collection[], items: readonly ItemSummary[], waiting: number): readonly NavGroup[] {
  return [
    { items: [
      { id: "all", label: N.vault, badge: count(items.length) },
      { id: "trash", label: N.trash },
    ] },
    { title: N.folders, items: collections.map((c) => ({ id: `vault:${c.id}`, label: c.name, badge: count(c.items) })) },
    { title: N.tools, items: [
      { id: "health", label: N.health },
      { id: "generator", label: N.generator },
      { id: "approvals", label: N.agentsAndDevices, badge: count(waiting) },
    ] },
    { title: N.appGroup, items: [{ id: "settings", label: N.settings }] },
  ];
}

/** The status line's words for sync. What it does not know it does not claim. */
function syncLine(status: SyncStatus | undefined, unlocked: boolean, check: SyncCheck, lastSyncedAt: number | undefined): { value: string; tone: "warn" | "bad" | "idle"; look: boolean } {
  const S = COPY.status;
  const quiet = (value: string) => ({ value, tone: "idle" as const, look: false });
  if (!unlocked) return quiet(S.syncLocked);
  if (check === "failed") return { value: lastSyncedAt === undefined ? S.syncUnchecked : S.syncUncheckedSince(formatUnixDateTime(lastSyncedAt)), tone: "warn", look: true };
  if (!status) return quiet(S.syncChecking);
  if (syncSeverity(status) === "bad") return { value: S.syncAttention, tone: "bad", look: true };
  if (status.state === "off") return quiet(S.syncLocalOnly);
  if (syncIssues(status).length > 0) return { value: S.syncAttention, tone: "warn", look: true };
  if (status.state === "backoff") return quiet(S.syncOffline);
  if (status.state === "idle" && status.pending_ops) return quiet(S.syncWaiting(status.pending_ops));
  return quiet((COPY.sync.states as Record<string, string>)[status.state] ?? status.state);
}

/** The tabs of "Agents and devices". The place's own id in the sidebar is the first. */
const AGENT_TABS = [
  { id: "approvals", label: N.approvals },
  { id: "principals", label: N.principals },
  { id: "workloads", label: N.workloads },
  { id: "activity", label: N.activity },
  { id: "devices", label: N.devices },
  { id: "sync", label: N.syncStatus },
] as const;

/** The item types that have a tab of their own; the rest are under More. */
const MAIN_KINDS = ["login", "passkey", "card"] as const;

export default function App() {
  const { phase, finish } = useStartupGate({ settings, licensingEnabled, requirements: { requiredVersion, requiredDocumentsHash } });
  const [active, setActive] = useState("all");
  const { leave } = useUnsaved();
  const [openItem, setOpenItem] = useState<string>();
  // The item opens in its form with the generator, for a new password.
  const [renewItem, setRenewItem] = useState(false);
  const goTo = (id: string) => leave(() => { setOpenItem(undefined); setRenewItem(false); setActive(id); });
  const [settingsSection, setSettingsSection] = useState<string>();
  const { reply: doctor, run: runDoctor } = useDoctor(doctorClient);
  const [quickOpen, setQuickOpen] = useState(false);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  // Where the list of items puts its search and its New item button: in the title bar.
  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null);
  const platform = getPlatform();

  // What the window holds, when it is read and when it is dropped, a copied secret included, is @rightkit/vault-ui's.
  // On a drop the app closes its overlay.
  const { status, phase: vaultScreen, activeCapture, collections, items, pending, syncStatus, syncCheck, lastSyncedAt, error: vaultError, lockError: notice, refresh, lock, locked, dismissCapture } = useVaultSession({
    enabled: phase.kind === "app",
    vault,
    approvals: agents.approvals,
    syncStatus: sync.status,
    clipboard,
    onDrop: () => { setQuickOpen(false); setRenewItem(false); },
  });
  const unlocked = status?.unlocked === true;
  usePresence({ enabled: unlocked, mark: syncStatus?.head_seq, refresh: () => void refresh(), tell: () => void defaults.get().catch(() => undefined) });
  const [shortcut] = useShortcut();
  // Registered with the system it works here too. Otherwise the window has keys of its own.
  const everywhere = shortcut !== undefined && shortcut.problem === null;
  // The system-wide shortcut (the app process's) opens the same search as the titlebar button.
  useEffect(() => {
    if (!shell) return;
    const stop = listen("ward://quick-access", () => setQuickOpen(true));
    return () => void stop.then((unlisten) => unlisten());
  }, []);
  // Lock in the menu bar menu. The window may be hidden; it holds the vault's screen all the same.
  useEffect(() => {
    if (!shell) return;
    const stop = shell.tray.onEvent((e) => { if (e.kind === "menu" && e.id === "lock") void lock(); });
    return () => void stop.then((unlisten) => unlisten());
  }, [lock]);
  // The list views search again when this changes identity, so it changes only with the items or the destination.
  const shownItems = useMemo(() => itemsIn(items, active), [items, active]);

  if (phase.kind === "loading") return <p className="p-4" data-testid="loading">{COPY.loading}</p>;
  if (phase.kind === "error") return (
    <div className="flex flex-col items-start gap-3 p-4">
      <p className="m-0" role="alert" data-testid="startup-error">{errorText(phase.error)}</p>
      <Button variant="primary" data-testid="startup-again" onClick={() => location.reload()}>{COPY.startAgain}</Button>
    </div>
  );
  if (phase.kind === "setup") return <Setup licensing={phase.licensing} onDone={finish} />;

  const openExternal = (url: string) => shell?.openExternal(url);
  const agentsTab = AGENT_TABS.some((t) => t.id === active);
  // The vault place and its type tabs are one destination in the sidebar.
  const inVault = active === "all" || active.startsWith("kind:");
  const place = agentsTab ? "approvals" : inVault ? "all" : active;
  const nav = navFor(collections, items, pending + (syncStatus?.conflicts ?? 0));
  const moreKinds = ITEM_KINDS.filter((k) => !(MAIN_KINDS as readonly string[]).includes(k));
  const tab = (id: string, label: string, badge?: string) => (
    <Button key={id} variant={active === id ? "secondary" : "ghost"} size="sm" data-testid={`tab-${id}`} aria-current={active === id ? "page" : undefined} onClick={() => goTo(id)}>
      {label}{badge ? <span className="rp-muted text-xs"> {badge}</span> : null}
    </Button>
  );
  const tabs = inVault ? (
    <div className="flex flex-wrap items-center gap-1 px-3 pt-3" data-testid="kind-tabs">
      {tab("all", N.all, count(items.length))}
      {MAIN_KINDS.map((k) => tab(`kind:${k}`, kindLabel(k, KIND_NAMES), count(itemsIn(items, `kind:${k}`).length)))}
      <Select<string>
        label={N.more}
        data-testid="kind-more"
        value={moreKinds.some((k) => active === `kind:${k}`) ? active : ""}
        options={[{ value: "", label: N.more }, ...moreKinds.map((k) => ({ value: `kind:${k}`, label: kindLabel(k, KIND_NAMES) }))]}
        onChange={(value) => { if (value) goTo(value); }}
      />
    </div>
  ) : agentsTab ? (
    <div className="flex flex-wrap items-center gap-1 px-3 pt-3" data-testid="agent-tabs">
      {AGENT_TABS.map((t) => tab(t.id, t.label, t.id === "approvals" ? count(pending) : t.id === "sync" ? count(syncStatus?.conflicts ?? 0) : undefined))}
    </div>
  ) : null;
  const syncNow = syncLine(syncStatus, unlocked, syncCheck, lastSyncedAt);
  const toUnlock = <Notice tone="info" action={<Button variant="secondary" size="sm" data-testid="settings-unlock" onClick={() => goTo("all")}>{COPY.unlock.unlock}</Button>}>{COPY.unlock.unlockTitle}</Notice>;
  return (
    <AppShell
      title={navLabel(nav, place, COPY.app)}
      groups={nav}
      activeId={place}
      onNavigate={(id) => { if (id === "generator") setGeneratorOpen(true); else goTo(id); }}
      sidebarResizable={{ storageKey: "ward.sidebar" }}
      wordmark={<span className="wd-wordmark">{COPY.app}</span>}
      titlebarEnd={
        <div className="flex items-center gap-2">
          <div ref={setSearchSlot} className="flex items-center gap-2" data-testid="titlebar-search" />
          <span className="rp-tag wd-bar-state" data-tone="idle" data-testid="vault-state">{unlocked ? COPY.titlebar.unlocked : COPY.titlebar.locked}</span>
          <Button variant="ghost" size="sm" data-testid="quick-access" title={COPY.titlebar.quickAccessHint(everywhere ? shortcut.chord : formatChord(QUICK_ACCESS_CHORD).join("+"))} disabled={!unlocked} onClick={() => setQuickOpen(true)}>{COPY.titlebar.quickAccess}</Button>
          <Button variant="secondary" size="sm" data-testid="lock" disabled={!unlocked} onClick={() => void lock()}>{COPY.titlebar.lock}</Button>
        </div>
      }
      statusFooter={
        <>
          <StatusRow tone="idle" label={COPY.status.engine} value={doctor || status ? COPY.status.engineRunning : COPY.status.engineValue} />
          <StatusRow tone={syncNow.tone} label={COPY.status.sync} value={syncNow.value} />
          {syncNow.look ? <div className="px-2"><Button variant="ghost" size="sm" data-testid="status-open-sync" onClick={() => goTo("sync")}>{COPY.status.syncOpen}</Button></div> : null}
          <StatusRow tone="idle" label={COPY.status.agents} value={pending > 0 ? COPY.status.agentsWaiting(pending) : COPY.status.agentsValue} />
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
        tabs={tabs}
        searchSlot={searchSlot}
        syncStatus={syncStatus}
        onImport={() => { setSettingsSection("migration"); setActive("settings"); }}
        onBrowsers={() => { setSettingsSection("browsers"); setActive("settings"); }}
        onSync={() => setActive("sync")}
        onOpenItem={(id, renew = false) => { setOpenItem(id); setRenewItem(renew); setActive("all"); }}
        openItem={openItem}
        renewItem={renewItem}
        generatorOpen={generatorOpen}
        onGenerator={setGeneratorOpen}
        phase={vaultScreen}
        activeCapture={activeCapture}
        onDismissCapture={dismissCapture}
        vaultError={vaultError}
        notice={notice}
        ownShortcut={!everywhere}
        quickOpen={quickOpen}
        onQuickOpen={setQuickOpen}
        onRefresh={() => void refresh()}
        onLocked={locked}
        settings={
          <SettingsPanel
            backend={settings}
            {...(settingsSection === undefined ? {} : { activeId: settingsSection })}
            onActiveChange={(id) => leave(() => setSettingsSection(id))}
            sections={[
              {
                id: "migration",
                label: N.migration,
                order: 40,
                keywords: ["import", "export", "csv"],
                render: () => unlocked ? <MigrationView collections={collections} onImported={() => void refresh()} /> : toUnlock,
              } satisfies SettingsSection,
              {
                id: "recovery",
                label: N.recoveryBackup,
                order: 45,
                keywords: ["backup", "restore", "recovery code"],
                render: () => unlocked ? <RecoveryView onSync={() => goTo("sync")} /> : toUnlock,
              } satisfies SettingsSection,
              {
                id: "security",
                label: securityCopy.sectionLabel,
                order: 50,
                keywords: ["biometric", "touch id", "windows hello", "password", "master password"],
                render: () => unlocked ? <SecuritySettings status={status} onChanged={() => void refresh()} onLocked={locked} /> : <div className="flex flex-col gap-3">{toUnlock}<SecuritySettings status={status} onChanged={() => void refresh()} onLocked={locked} /></div>,
              } satisfies SettingsSection,
              {
                id: "browsers",
                label: browsersCopy.title,
                order: 55,
                keywords: ["extension", "chrome", "edge", "brave", "firefox", "autofill"],
                render: () => <BrowsersPanel unlocked={unlocked} onLocked={locked} />,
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
