import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, ConfirmDialog, EmptyState, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { healthCopy as T } from "../copy/health";
import { pickFolder } from "../lib/files";
import { MAX_DEV_FOLDERS, type Advice, type DevFinding, type FindingKind, type HealthReport, type ItemHealth, type ItemSummary } from "@rightkit/vault-ui";
import { health } from "../lib/clients";
import { useVaultGuard } from "../lib/session";

type Filter = "all" | "breached" | "weak" | "reused" | "old" | "2fa";

function hasIssue(h: ItemHealth): boolean {
  return h.weak || Boolean(h.reused_group) || Boolean(h.duplicate_group) || h.old || h.missing_2fa_hint || h.breached === true;
}

/** The step and its reason from the engine's externally tagged `Advice`. */
function adviceParts(advice: Advice): { step: string; reason: string } {
  const [step, reason] = Object.entries(advice)[0] ?? ["none", "nothing_due"];
  return { step: T.advice[step] ?? step, reason: T.adviceReasons[String(reason)] ?? String(reason) };
}

function findingText(kind: FindingKind): string {
  if (typeof kind === "string") return T.devKinds[kind] ?? kind;
  return `${T.devKinds.expired_token} · ${T.devExpired(new Date(kind.expired_token.at * 1000).toLocaleDateString())}`;
}

/**
 * Local password health, the opt-in k-anonymity breach check (RP-C47, RP-C48, RP-C90) and the developer file scan.
 * Backed by `rightkit-vault-health` inside the engine; no password or hash reaches the window.
 */
export default function HealthView({ items }: { items: readonly ItemSummary[] }) {
  const guard = useVaultGuard();
  const [report, setReport] = useState<HealthReport | undefined>();
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState(false);
  const [breaching, setBreaching] = useState(false);
  const [confirmBreach, setConfirmBreach] = useState(false);
  const [error, setError] = useState("");

  const [folders, setFolders] = useState<string[]>([]);
  const [findings, setFindings] = useState<readonly DevFinding[] | undefined>();
  const [confirmScan, setConfirmScan] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [folderError, setFolderError] = useState("");

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const load = useCallback(async () => {
    setBusy(true); setError("");
    const next = await guard(() => health.report(), () => setError(T.failed));
    setBusy(false);
    if (next) setReport(next);
  }, [guard]);

  // Load once when the view opens. `load` changes identity on every App render (the guard depends on an inline
  // `onLocked`), so depending on it would re-run the local analysis and wipe the opt-in breach-check result.
  // Later loads come only from Refresh.
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runBreachCheck = async () => {
    setConfirmBreach(false);
    setBreaching(true); setError("");
    const next = await guard(() => health.breachCheck(), setError);
    setBreaching(false);
    if (next) setReport(next);
  };

  const addFolder = async () => {
    setFolderError("");
    const picked = await guard(() => pickFolder(), setFolderError);
    if (!picked) return;
    if (folders.includes(picked)) return;
    if (folders.length >= MAX_DEV_FOLDERS) { setFolderError(T.devFoldersNote(MAX_DEV_FOLDERS)); return; }
    setFolders([...folders, picked]);
    setFindings(undefined);
  };

  const runScan = async () => {
    setConfirmScan(false);
    setScanning(true); setScanError(""); setFindings(undefined);
    const next = await guard(() => health.devFiles(folders), (m) => setScanError(m || T.devFailed));
    setScanning(false);
    if (next) setFindings(next.findings);
  };

  const rows = useMemo(() => {
    if (!report) return [];
    return report.items.filter((h) => {
      if (filter === "breached") return h.breached === true;
      if (filter === "weak") return h.weak;
      if (filter === "reused") return Boolean(h.reused_group) || Boolean(h.duplicate_group);
      if (filter === "old") return h.old;
      if (filter === "2fa") return h.missing_2fa_hint;
      return hasIssue(h);
    });
  }, [report, filter]);

  const s = report?.summary;

  return (
    <div className="h-full min-h-0 overflow-y-auto p-6" data-testid="health-view">
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="m-0 text-xl font-semibold">{T.title}</h1>
            <p className="rp-muted mt-1 mb-0 text-sm">{T.intro}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" data-testid="health-refresh" disabled={busy || breaching} onClick={() => void load()}>
              {T.refresh}
            </Button>
            <Button variant="primary" size="sm" data-testid="health-breach-check" disabled={busy || breaching} onClick={() => setConfirmBreach(true)}>
              {breaching ? T.breachRunning : T.breachButton}
            </Button>
          </div>
        </header>

        {error ? <Notice tone="bad" data-testid="health-error">{error}</Notice> : null}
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
            <Button key={id} variant={filter === id ? "primary" : "ghost"} size="sm" data-testid={`health-filter-${id}`} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label}
            </Button>
          ))}
        </div>

        {!report ? null : report.summary.items === 0 ? (
          <EmptyState title={T.empty}>{T.emptyBody}</EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState title={T.allClear}>{T.allClearBody}</EmptyState>
        ) : (
          <div className="rp-panel divide-y" style={{ borderColor: "var(--rk-line)" }} data-testid="health-list">
            {rows.map((h) => {
              const item = byId.get(h.item_id);
              const advice = adviceParts(h.advice);
              return (
                <div key={h.item_id} className="rp-line flex flex-col gap-1.5 px-4 py-3" data-testid="health-row">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{item?.title ?? h.item_id}</div>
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
            {folders.length === 0 ? <div className="rp-muted text-sm">{T.devFoldersNote(MAX_DEV_FOLDERS)}</div> : null}
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0" data-testid="dev-folder-list">
              {folders.map((folder) => (
                <li key={folder} className="flex items-center justify-between gap-2">
                  <span className="rp-mono min-w-0 truncate text-sm">{folder}</span>
                  <Button variant="ghost" size="sm" data-testid="dev-folder-remove" aria-label={`${T.devRemove} ${folder}`} disabled={scanning} onClick={() => { setFolders(folders.filter((f) => f !== folder)); setFindings(undefined); }}>
                    {T.devRemove}
                  </Button>
                </li>
              ))}
            </ul>
            {folderError ? <Notice tone="bad" data-testid="dev-folder-error">{folderError}</Notice> : null}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" data-testid="dev-folder-add" disabled={scanning || folders.length >= MAX_DEV_FOLDERS} onClick={() => void addFolder()}>
                {T.devAdd}
              </Button>
              <Button variant="primary" data-testid="dev-scan" disabled={scanning || folders.length === 0} onClick={() => setConfirmScan(true)}>
                {scanning ? T.devScanning : T.devScan}
              </Button>
            </div>
          </div>
          {scanError ? <Notice tone="bad" data-testid="dev-scan-error">{scanError}</Notice> : null}
          {findings ? (
            findings.length === 0 ? (
              <Notice tone="ok" data-testid="dev-scan-none">{T.devNone}</Notice>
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
          onConfirm={() => void runBreachCheck()}
          onCancel={() => setConfirmBreach(false)}
        />
      ) : null}
      {confirmScan ? (
        <ConfirmDialog
          title={T.devConfirmTitle}
          description={T.devConfirmBody}
          confirmLabel={T.devConfirmAction}
          cancelLabel={T.cancel}
          onConfirm={() => void runScan()}
          onCancel={() => setConfirmScan(false)}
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
