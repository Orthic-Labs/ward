import { useCallback, useEffect, useState } from "react";
import { Button, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { securityCopy } from "../copy/recovery";
import type { VaultEvent } from "@rightkit/vault-ui";
import { events } from "../lib/clients";
import { useVaultGuard } from "../lib/session";

const T = securityCopy.events;

const stamp = (unix: number) => new Date(unix * 1000).toLocaleString();
const kindText = (kind: string): string => T.kinds[kind] ?? T.unknown;

/**
 * The owner event log: what the owner did with this vault, newest first, with no names and no contents. The engine
 * keeps and prunes the log; this panel reads it and shows each event's kind, time and result.
 */
export default function EventsPanel() {
  const guard = useVaultGuard();
  const [rows, setRows] = useState<VaultEvent[] | undefined>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setBusy(true); setNotice("");
    const next = await guard(() => events.list(), (m) => setNotice(m || securityCopy.failed));
    setBusy(false);
    if (next) setRows(next);
  }, [guard]);

  useEffect(() => { void load(); }, [load]);

  return (
    <>
      <SectionTitle>{T.title}</SectionTitle>
      <section className="rp-panel flex flex-col gap-4 p-5" data-testid="events-panel" aria-label={T.title}>
        <p className="rp-muted m-0 text-sm">{T.body}</p>
        {notice ? <Notice tone="bad" data-testid="events-notice">{notice}</Notice> : null}
        <div>
          <Button variant="secondary" data-testid="events-refresh" disabled={busy} onClick={() => void load()}>{busy ? T.refreshing : T.refresh}</Button>
        </div>
        {rows && rows.length === 0 ? <p className="rp-muted m-0 text-sm" data-testid="events-empty">{T.empty}</p> : null}
        {rows && rows.length > 0 ? (
          <ol className="m-0 max-h-96 list-none overflow-y-auto p-0" data-testid="events-list" aria-label={T.title}>
            {rows.map((row, i) => (
              <li key={`${row.at}-${row.kind}-${i}`} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b py-2 text-sm" data-testid="event-row" data-kind={row.kind}>
                <span className="rp-mono rp-muted" data-testid="event-time">{stamp(row.at)}</span>
                <span className="font-medium" data-testid="event-kind">{kindText(row.kind)}</span>
                <span className={row.ok ? "rp-muted" : "font-medium"} data-testid="event-result">{row.ok ? T.worked : T.didNotWork}</span>
                {row.count !== undefined ? <span className="rp-muted" data-testid="event-count">{T.count(row.count)}</span> : null}
              </li>
            ))}
          </ol>
        ) : null}
      </section>
    </>
  );
}
