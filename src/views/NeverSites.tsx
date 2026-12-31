import { Button, Notice } from "@rightkit/react-shell/react";
import { hostOf, useNeverSites, useViewGuard } from "@rightkit/vault-ui";
import { browsersCopy as T } from "../copy/browsers";
import { browsers } from "../lib/clients";

/** The sites the person said "never" for when the extension offered to save a login. Read only while Ward is open. */
export default function NeverSites({ onLocked }: { onLocked: () => void }) {
  const guard = useViewGuard(onLocked);
  const { sites, problem, remove } = useNeverSites({ client: browsers, guard });
  if (problem === undefined && !sites?.length) return null;
  return (
    <details data-testid="never-sites">
      <summary className="cursor-pointer text-sm">{T.never(sites?.length ?? 0)}</summary>
      <p className="rp-muted mt-2 mb-0 text-sm">{T.neverNote}</p>
      {problem ? <Notice tone="bad" data-testid="never-problem">{problem === "load" ? T.neverLoad : T.neverFailed}</Notice> : null}
      <ul className="m-0 mt-2 flex max-h-64 list-none flex-col gap-1 overflow-y-auto p-0 text-sm">
        {(sites ?? []).map((site) => (
          <li key={site} className="flex items-center justify-between gap-3" data-testid="never-site">
            <span className="min-w-0 truncate" title={site}>{hostOf(site)}</span>
            <Button variant="ghost" size="sm" aria-label={`${T.neverUndo}: ${hostOf(site)}`} onClick={() => void remove(site)}>{T.neverUndo}</Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
