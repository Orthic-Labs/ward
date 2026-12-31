import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { formatUnixDate } from "@rightkit/platform-ui";
import { Button, ConfirmDialog, EmptyState, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { healthCopy as T } from "../copy/health";
import { pickFolder } from "../lib/files";
import { useVaultGuard, hostOf, MAX_DEV_FOLDERS, adviceParts, findingParts, healthRows, useConfirm, useHealthView, type Advice, type FindingKind, type HealthFilter, type ItemSummary } from "@rightkit/vault-ui";
import { health } from "../lib/clients";
import { canOpen, openSite } from "../lib/shell";

/** Where the person was in the list, kept while they look at an item. */
export interface HealthPlace { filter: HealthFilter; top: number }
export const HEALTH_START: HealthPlace = { filter: "all", top: 0 };


/** The words for the engine's advice. */
function adviceText(advice: Advice): { step: string; reason: string } {
  const { step, reason } = adviceParts(advice);
  return { step: T.advice[step] ?? step, reason: T.adviceReasons[reason] ?? reason };
}

function findingText(finding: FindingKind): string {
  const { kind, expiredAt } = findingParts(finding);
  if (expiredAt === undefined) return T.devKinds[kind] ?? kind;
  return `${T.devKinds.expired_token} · ${T.devExpired(formatUnixDate(expiredAt))}`;
}

/**
 * Local password health, the opt-in k-anonymity breach check (RP-C47, RP-C48, RP-C90) and the developer file scan.
 * Backed by `rightkit-vault-health` inside the engine; no password or hash reaches the window.
 */
export default function HealthView({ items, place, onOpen, onRenew }: { items: readonly ItemSummary[]; place: RefObject<HealthPlace>; onOpen: (id: string) => void; /** Opens the item's form with the generator. */ onRenew: (id: string) => void }) {
  const guard = useVaultGuard();
  // The report is read once when the view opens; later reads come only from Refresh.
  const [{ report, busy, breaching, error, folders, findings, scanning, scanError, folderError }, view] = useHealthView({
    health,
    guard,
    pickFolder: () => pickFolder(),
    words: { failed: T.failed, scanFailed: T.devFailed, foldersFull: T.devFoldersNote(MAX_DEV_FOLDERS) },
  });
  const [filter, setFilter] = useState<HealthFilter>(place.current.filter);
  const [siteFailed, setSiteFailed] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const read = report !== undefined;
  // The list has its height once the report is there.
  useLayoutEffect(() => { if (read && page.current) page.current.scrollTop = place.current.top; }, [read, place]);
  const [{ pending: confirmBreach }, breach] = useConfirm(() => void view.breachCheck());
  const [{ pending: confirmScan }, devScan] = useConfirm(() => void view.scan());

  const rows = useMemo(() => healthRows(report, items, filter), [report, items, filter]);

  const s = report?.summary;

  return (
    <div ref={page} className="h-full min-h-0 overflow-y-auto p-6" data-testid="health-view" onScroll={(e) => { if (read) place.current.top = e.currentTarget.scrollTop; }}>
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="m-0 text-xl font-semibold">{T.title}</h1>
            <p className="rp-muted mt-1 mb-0 text-sm">{T.intro}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" data-testid="health-refresh" disabled={busy || breaching} onClick={() => void view.load()}>
              {T.refresh}
            </Button>
            <Button variant="primary" size="sm" data-testid="health-breach-check" disabled={busy || breaching} onClick={() => breach.ask(true)}>
              {breaching ? T.breachRunning : T.breachButton}
            </Button>
          </div>
        </header>

        {error ? <Notice tone="bad" data-testid="health-error">{error}</Notice> : null}
        {siteFailed ? <Notice tone="bad" data-testid="health-site-failed">{T.openSiteFailed}</Notice> : null}
        {s && s.lookups_failed > 0 ? <Notice tone="warn" data-testid="health-lookups-failed">{T.lookupsFailed(s.lookups_failed)}</Notice> : null}

        {s ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="health-summary">
            <Stat label={T.statTotal} value={String(s.items)} />
            <Stat label={T.statWeak} value={String(s.weak)} bad={s.weak > 0} />
            <Stat label={T.statReused} value={String(s.reused_items)} bad={s.reused_items > 0} />
            <Stat label={T.statOld} value={String(s.old)} bad={s.old > 0} />
            <Stat label={T.stat2fa} value={String(s.missing_2fa_hint)} />
            <Stat label={T.statBreached} value={s.breached === null ? T.notChecked : String(s.breached)} bad={(s.breached ?? 0) > 0} />
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2" role="group" aria-label={T.title}>
          {(
            [
              ["all", T.filterAll],
              ["breached", T.filterBreached],
              ["weak", T.filterWeak],
              ["reused", T.filterReused],
              ["old", T.filterOld],
              ["2fa", T.filter2fa],
            ] as const
          ).map(([id, label]) => (
            <Button key={id} variant={filter === id ? "primary" : "ghost"} size="sm" data-testid={`health-filter-${id}`} aria-pressed={filter === id} onClick={() => { place.current.filter = id; setFilter(id); }}>
              {label}
            </Button>
          ))}
        </div>

        {!report ? null : report.summary.items === 0 ? (
          <EmptyState title={T.empty}>{T.emptyBody}</EmptyState>
        ) : rows.length === 0 ? (
          filter === "all"
            ? <EmptyState title={T.allClear}>{T.allClearBody}{report.summary.breached === null ? ` ${T.allClearNoBreach}` : ""}</EmptyState>
            : <EmptyState title={T.noneOfKind}>{T.noneOfKindBody}</EmptyState>
        ) : (
          <div className="rp-panel divide-y" style={{ borderColor: "var(--rk-line)" }} data-testid="health-list">
            {rows.map(({ health: h, item }) => {
              const advice = adviceText(h.advice);
              const renew = adviceParts(h.advice).step === "change_password";
              const site = item?.origins.find(canOpen);
              return (
                <div key={h.item_id} className="rp-line flex flex-col gap-1.5 px-4 py-3" data-testid="health-row">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      {item ? (
                        <button type="button" className="block max-w-full cursor-pointer truncate border-0 bg-transparent p-0 text-left font-medium underline" style={{ color: "inherit" }} data-testid="health-open" aria-label={T.open(item.title)} onClick={() => onOpen(item.id)}>{item.title}</button>
                      ) : <div className="truncate font-medium">{h.item_id}</div>}
                      {item?.username ? <div className="rp-muted truncate text-xs">{item.username}</div> : null}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {h.breached === true ? <span className="rp-tag" data-tone="bad">{T.badgeBreached}</span> : null}
                      {h.weak ? <span className="rp-tag" data-tone="bad">{T.badgeWeak}</span> : null}
                      {h.reused_group ? <span className="rp-tag" data-tone="bad">{T.badgeReused(h.reused_group)}</span> : null}
                      {h.duplicate_group ? <span className="rp-tag" data-tone="idle">{T.badgeDuplicate(h.duplicate_group)}</span> : null}
                      {h.old ? <span className="rp-tag" data-tone="idle">{T.badgeOld}</span> : null}
                      {h.missing_2fa_hint ? <span className="rp-tag" data-tone="idle">{T.badge2fa}</span> : null}
                    </div>
                  </div>
                  <div className="text-sm" data-testid="health-advice">
                    <span className="rp-muted">{T.adviceLabel}: </span>{advice.step}
                    <span className="rp-muted"> · {advice.reason}</span>
                  </div>
                  {h.weak_reasons.length > 0 ? (
                    <div className="rp-muted text-xs" data-testid="health-reasons">
                      {T.reasonsTitle}: {h.weak_reasons.map((r) => T.reasons[r] ?? r).join(" · ")}
                    </div>
                  ) : null}
                  {item ? (
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" size="sm" data-testid="health-open-item" aria-label={T.open(item.title)} onClick={() => onOpen(item.id)}>{T.openItem}</Button>
                      {renew ? <Button variant="secondary" size="sm" data-testid="health-renew" aria-label={T.renewFor(item.title)} onClick={() => onRenew(item.id)}>{T.renew}</Button> : null}
                      {site ? <Button variant="ghost" size="sm" data-testid="health-open-site" onClick={() => { setSiteFailed(false); void openSite(site).catch(() => setSiteFailed(true)); }}>{T.openSite(hostOf(site))}</Button> : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        <section className="rp-line flex flex-col gap-4 border-t pt-6" data-testid="dev-files">
          <div>
            <SectionTitle as="h2">{T.devTitle}</SectionTitle>
            <p className="rp-muted mt-1 mb-0 text-sm">{T.devBody}</p>
          </div>
          <div className="flex flex-col gap-2">
            <div className="text-sm font-medium">{T.devFolders} <span className="rp-muted font-normal">{T.devFoldersNote(MAX_DEV_FOLDERS)}</span></div>
            {folders.length === 0 ? <div className="rp-muted text-sm">{T.devFoldersNone}</div> : null}
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0" data-testid="dev-folder-list">
              {folders.map((folder) => (
                <li key={folder} className="flex items-center justify-between gap-2">
                  <span className="rp-mono min-w-0 truncate text-sm">{folder}</span>
                  <Button variant="ghost" size="sm" data-testid="dev-folder-remove" aria-label={`${T.devRemove} ${folder}`} disabled={scanning} onClick={() => view.removeFolder(folder)}>
                    {T.devRemove}
                  </Button>
                </li>
              ))}
            </ul>
            {folderError ? <Notice tone="bad" data-testid="dev-folder-error">{folderError}</Notice> : null}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" data-testid="dev-folder-add" disabled={scanning || folders.length >= MAX_DEV_FOLDERS} onClick={() => void view.addFolder()}>
                {T.devAdd}
              </Button>
              <Button variant="primary" data-testid="dev-scan" disabled={scanning || folders.length === 0} onClick={() => devScan.ask(true)}>
                {scanning ? T.devScanning : T.devScan}
              </Button>
            </div>
          </div>
          {scanError ? <Notice tone="bad" data-testid="dev-scan-error">{scanError}</Notice> : null}
          {findings ? (
            findings.length === 0 ? (
              <Notice tone="info" data-testid="dev-scan-none">{T.devNone}</Notice>
            ) : (
              <div className="flex flex-col gap-2" data-testid="dev-scan-results">
                <Notice tone="warn">{T.devFound(findings.length)}</Notice>
                <div className="rp-panel divide-y" data-testid="dev-finding-list">
                  {findings.map((f) => (
                    <div key={f.path} className="rp-line flex flex-col gap-0.5 px-4 py-2.5" data-testid="dev-finding">
                      <span className="rp-mono truncate text-sm">{f.path}</span>
                      <span className="rp-muted text-xs">{findingText(f.kind)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )
          ) : null}
        </section>
      </div>

      {confirmBreach ? (
        <ConfirmDialog
          title={T.breachConfirmTitle}
          description={T.breachConfirmBody}
          confirmLabel={T.breachConfirmAction}
          cancelLabel={T.cancel}
          onConfirm={breach.confirm}
          onCancel={breach.cancel}
        />
      ) : null}
      {confirmScan ? (
        <ConfirmDialog
          title={T.devConfirmTitle}
          description={T.devConfirmBody}
          confirmLabel={T.devConfirmAction}
          cancelLabel={T.cancel}
          onConfirm={devScan.confirm}
          onCancel={devScan.cancel}
        />
      ) : null}
    </div>
  );
}

function Stat({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div className="rp-panel flex flex-col gap-0.5 px-3 py-2.5">
      <span className="rp-muted text-xs">{label}</span>
      <span className="text-lg font-semibold" style={bad ? { color: "var(--rk-bad, var(--rk-danger))" } : undefined}>
        {value}
      </span>
    </div>
  );
}
