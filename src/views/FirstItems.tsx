import { Button, EmptyState } from "@rightkit/react-shell/react";
import { syncShownState, type SyncStatus } from "@rightkit/vault-ui";
import { COPY } from "../copy";

const T = COPY.vault;

/** What a vault without a single item shows in place of the list. One that syncs and never has yet is waiting for them. */
export default function FirstItems({ sync, onAdd, onImport, onSync }: {
  sync: SyncStatus | undefined;
  onAdd: () => void;
  onImport: () => void;
  onSync: () => void;
}) {
  if (sync?.configured && !sync.last_sync_at) {
    const shown = syncShownState(sync);
    return (
      <div role="status" data-testid="first-waiting">
        <EmptyState title={T.arriving} action={<Button data-testid="first-sync" onClick={onSync}>{T.arrivingAction}</Button>}>
          {T.arrivingBody} {shown ? (COPY.sync.states as Record<string, string>)[shown] : null}
        </EmptyState>
      </div>
    );
  }
  return (
    <div data-testid="first-empty">
      <EmptyState
        title={T.first}
        action={
          <span className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" data-testid="first-import" onClick={onImport}>{T.firstImport}</Button>
            <Button data-testid="first-add" onClick={onAdd}>{T.firstAdd}</Button>
          </span>
        }
      >
        {T.firstBody}
      </EmptyState>
    </div>
  );
}
