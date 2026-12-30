import { Button, EmptyState } from "@rightkit/react-shell/react";
import type { SyncStatus } from "@rightkit/vault-ui";
import { COPY } from "../copy";

const T = COPY.vault;

/** `arriving`: an account's items are on their way for the first time. `away`: they cannot be fetched now. */
export type FirstItemsState = "empty" | "arriving" | "away";

/** Why a vault without a single item has none. A vault that has synced once, or syncs with nothing, is empty. */
export function firstItemsState(count: number, sync: SyncStatus | undefined): FirstItemsState | undefined {
  if (count > 0) return undefined;
  if (!sync?.configured || (sync.last_sync_at ?? null) !== null) return "empty";
  return sync.state === "starting" || sync.state === "syncing" ? "arriving" : "away";
}

/** What a vault without items shows in place of the list. */
export default function FirstItems({ state, onAdd, onImport, onSync }: {
  state: FirstItemsState;
  onAdd: () => void;
  onImport: () => void;
  onSync: () => void;
}) {
  if (state === "arriving") return <div role="status" data-testid="first-arriving"><EmptyState title={T.arriving}>{T.arrivingBody}</EmptyState></div>;
  if (state === "away") {
    return (
      <div data-testid="first-away">
        <EmptyState title={T.notArrived} action={<Button data-testid="first-sync" onClick={onSync}>{T.notArrivedAction}</Button>}>{T.notArrivedBody}</EmptyState>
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
