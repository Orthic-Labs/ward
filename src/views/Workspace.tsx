import { useRef, useState, type ReactNode } from "react";
import { Button, Notice, useShortcuts } from "@rightkit/react-shell/react";
import { VaultSessionProvider, contentView, matchCapture, useCaptureConfirm, useSetAside, type CapturedLogin, type Collection, type ItemSummary, type SyncStatus, type VaultPhase, type VaultStatus } from "@rightkit/vault-ui";
import { defaults, vault } from "../lib/clients";
import { COPY } from "../copy";
import AgentsView, { type AgentsSection } from "./AgentsView";
import HealthView, { HEALTH_START, type HealthPlace } from "./HealthView";
import GeneratorDialog from "./GeneratorDialog";
import OwnerRequests from "./OwnerRequests";
import QuickAccess from "./QuickAccess";
import SyncView, { type SyncSection } from "./SyncView";
import TrashView from "./TrashView";
import UnlockView from "./UnlockView";
import VaultView from "./VaultView";
import ExtensionAsks, { waitingAsk } from "./ExtensionAsks";
import { surfacesCopy } from "../copy/surfaces";
import { useUnsaved } from "../lib/unsaved";
import { MovedAside } from "./SignInAgain";
import BrowserOffer from "./BrowserOffer";
import DeviceUnlockOffer from "./DeviceUnlockOffer";

export const QUICK_ACCESS_CHORD = "mod+shift+k";
const AGENT_SECTIONS: readonly AgentsSection[] = ["approvals", "principals", "workloads", "activity"];
const SYNC_SECTIONS: readonly SyncSection[] = ["sync", "devices"];

export interface WorkspaceProps {
  active: string;
  status: VaultStatus | undefined;
  collections: readonly Collection[];
  /** The items of the current destination (summaries, no secrets). */
  items: readonly ItemSummary[];
  /** Every item, for Quick Access. */
  allItems: readonly ItemSummary[];
  /** The row of tabs above the place's content, if it has one. */
  tabs: ReactNode;
  /** The title bar's place for the item search. */
  searchSlot: HTMLElement | null;
  syncStatus: SyncStatus | undefined;
  /** Opens the import, and the sync page. */
  onImport: () => void;
  /** Opens the browser extension's settings. */
  onBrowsers: () => void;
  onSync: () => void;
  /** Shows one item in the list of all, and the item to show there first. */
  onOpenItem: (id: string, renew?: boolean) => void;
  openItem: string | undefined;
  /** That item opens in its form, with the generator for a new password. */
  renewItem: boolean;
  generatorOpen: boolean;
  onGenerator: (open: boolean) => void;
  /** The session's phase: error, loading, locked or open. */
  phase: VaultPhase;
  /** The browser-extension capture to confirm now, if any. */
  activeCapture: CapturedLogin | undefined;
  onDismissCapture: (id: string) => void;
  vaultError: string;
  notice: string;
  /** The window answers its own Quick Access keys, as no system-wide shortcut does. */
  ownShortcut: boolean;
  quickOpen: boolean;
  onQuickOpen: (open: boolean) => void;
  onRefresh: () => void;
  onLocked: () => void;
  /** Settings is not vault data: it stays reachable while locked. */
  settings: ReactNode;
}

/**
 * The content plane, rendered inside the shell so it can register shortcuts. One rule for every vault-backed view:
 * when the vault is locked, or an engine call answers `locked`, the window shows UnlockView and holds no items.
 */
export default function Workspace(p: WorkspaceProps) {
  const content = contentView(p.active === "settings", p.phase, p.status);
  const { unlocked } = content;
  const healthPlace = useRef<HealthPlace>({ ...HEALTH_START });
  // Held here: the page that asks goes away with the vault, and the answer must not.
  const again = useSetAside({ vault, onChanged: p.onRefresh });
  useShortcuts([{ id: "ward.quick-access", chord: QUICK_ACCESS_CHORD, label: COPY.quick.title, group: COPY.app, allowInInput: true, when: () => unlocked && p.ownShortcut, run: () => p.onQuickOpen(true) }]);

  const agentsSection = AGENT_SECTIONS.find((x) => x === p.active);
  const syncSection = SYNC_SECTIONS.find((x) => x === p.active);
  // A browser that asks comes before everything, but not over unsaved work: that stays in place until the person looks.
  const { pending } = useUnsaved();
  const ask = waitingAsk(p.status);
  const [looked, setLooked] = useState<string>();
  const covered = ask !== undefined && (!unlocked || looked === ask.request || !pending());
  let body: ReactNode;
  if (content.view === "settings") body = p.settings;
  else if (content.view === "error") body = <p className="p-4" role="alert" data-testid="vault-error">{p.vaultError} <Button variant="secondary" size="sm" data-testid="vault-error-again" onClick={p.onRefresh}>{COPY.again}</Button></p>;
  else if (content.view === "loading") body = <p className="p-4">{COPY.loading}</p>;
  else if (content.view === "locked") body = <UnlockView status={content.status} onUnlocked={p.onRefresh} />;
  else if (agentsSection) body = <AgentsView section={agentsSection} />;
  else if (syncSection) body = <SyncView section={syncSection} again={again} onExport={p.onImport} />;
  else if (p.active === "health") body = <HealthView items={p.allItems} place={healthPlace} onOpen={p.onOpenItem} onRenew={(id) => p.onOpenItem(id, true)} />;
  else if (p.active === "trash") body = <TrashView onChanged={p.onRefresh} onOpen={p.onOpenItem} />;
  else body = (
    <div className="flex h-full min-h-0 flex-col">
      <DeviceUnlockOffer status={p.status} onChanged={p.onRefresh} onLocked={p.onLocked} />
      <BrowserOffer wait={p.allItems.length === 0} onSetUp={p.onBrowsers} />
      <div className="min-h-0 flex-1"><VaultView key={p.active} first={p.openItem} renew={p.renewItem} destination={p.active} items={p.items} collections={p.collections} searchSlot={p.searchSlot} bare={p.allItems.length === 0} syncStatus={p.syncStatus} onImport={p.onImport} onSync={p.onSync} onOpenItem={p.onOpenItem} onChanged={p.onRefresh} /></div>
    </div>
  );

  const { activeCapture } = p;

  return (
    <VaultSessionProvider onLocked={p.onLocked}>
      <div className="flex h-full min-h-0 flex-col">
        {p.notice ? <div className="p-3"><Notice tone="bad" data-testid="vault-notice-global">{p.notice}</Notice></div> : null}
        <MovedAside again={again} />
        {activeCapture ? (
          <CaptureBanner
            capture={activeCapture}
            items={p.allItems}
            collections={p.collections}
            onSaved={() => { p.onDismissCapture(activeCapture.id); p.onRefresh(); }}
            onDismiss={() => p.onDismissCapture(activeCapture.id)}
          />
        ) : null}
        {unlocked ? <OwnerRequests /> : null}
        {unlocked && content.view !== "settings" ? p.tabs : null}
        {ask && !covered ? (
          <div className="p-3"><Notice tone="info" data-testid="extension-waiting" action={<Button variant="secondary" size="sm" data-testid="extension-waiting-show" onClick={() => setLooked(ask.request)}>{surfacesCopy.waitingShow}</Button>}>{surfacesCopy.waiting(surfacesCopy.browsers[ask.browser] ?? ask.browser)}</Notice></div>
        ) : null}
        <div className="min-h-0 flex-1" hidden={covered}>{body}</div>
        {covered ? <div className="min-h-0 flex-1"><ExtensionAsks status={p.status} onDone={p.onRefresh} /></div> : null}
      </div>
      {p.generatorOpen && unlocked ? <GeneratorDialog onClose={() => p.onGenerator(false)} /> : null}
      {p.quickOpen && unlocked ? <QuickAccess onClose={() => p.onQuickOpen(false)} /> : null}
    </VaultSessionProvider>
  );
}

/** Owner confirmation banner for logins captured by the browser extension. Never auto-saves. */
function CaptureBanner({
  capture,
  items,
  collections,
  onSaved,
  onDismiss,
}: {
  capture: CapturedLogin;
  items: readonly ItemSummary[];
  collections: readonly Collection[];
  onSaved: () => void;
  onDismiss: () => void;
}) {
  const { busy, error, confirm } = useCaptureConfirm({
    capture,
    items,
    collections,
    // Sent only on the owner's confirmation.
    engine: { update: vault.update, save: vault.save, newItemCollection: defaults.newItemCollection },
    onSaved,
  });
  const matched = matchCapture(capture, items);

  return (
    <div className="rp-line flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3" data-testid="capture-banner">
      <div className="min-w-0 flex-1">
        <div className="font-medium text-sm">
          {matched ? COPY.capture.updateTitle(matched.title, capture.origin) : COPY.capture.newTitle(capture.origin)}
        </div>
        <div className="rp-muted text-xs">{COPY.capture.body(capture.username)}</div>
        {error ? <div className="rp-muted text-xs" role="alert">{error.reason === "no_collection" ? COPY.capture.noCollection : error.message}</div> : null}
      </div>
      <div className="flex gap-2">
        <Button variant="primary" size="sm" data-testid="capture-confirm" disabled={busy} onClick={() => void confirm()}>
          {busy ? COPY.capture.saving : (matched ? COPY.capture.update : COPY.capture.save)}
        </Button>
        <Button variant="ghost" size="sm" data-testid="capture-dismiss" disabled={busy} onClick={onDismiss}>
          {COPY.capture.dismiss}
        </Button>
      </div>
    </div>
  );
}
