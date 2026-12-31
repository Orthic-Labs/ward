import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Checkbox, EmptyState, Input, Notice, PromptDialog, Select } from "@rightkit/react-shell/react";
import { useWindowedList } from "@rightkit/platform-ui/headless";
import { COPY } from "../copy";
import { LIST } from "../copy/list";
import { useVaultGuard, itemSubtitle, itemsIn, SORT_KEYS, useVaultList, vaultNameReady, type SortKey, type Collection, type ItemSummary, type SyncStatus } from "@rightkit/vault-ui";
import { KIND_NAMES, search, trash, vault } from "../lib/clients";
import ItemDetail from "./ItemDetail";
import ItemForm from "./ItemForm";
import { useUnsaved } from "../lib/unsaved";
import FirstItems from "./FirstItems";

const T = COPY.vault;
const L = LIST.list;
/** Height of one row in the list, in pixels. Rows are placed by index, so only the rows in view exist in the page. */
const ROW_H = 60;
/** Rows drawn above and below the visible part, so a quick scroll does not show blank space. */
const OVERSCAN = 8;
const SORT_OPTIONS = SORT_KEYS.map((key) => ({ value: key, label: L.sort[key] }));

/**
 * List and detail panes inside the shell plane. The list is the engine's answer to `vault.search` for this destination
 * and the search text, sort and favorites filter; replies to an earlier request are dropped. The list is windowed, so
 * 10,000 hits cost only the rows in view. The detail pane is ItemDetail; nothing here reads a secret.
 *
 * `items` is the vault's item summaries. The list does not come from it: a new array means the vault changed, so the
 * search is asked again.
 */
export default function VaultView({ first, renew, destination, items, collections, searchSlot, bare, syncStatus, onImport, onSync, onOpenItem, onChanged }: {
  /** The item to open when the list appears, chosen somewhere else. */
  first: string | undefined;
  /** Open it in its form, with the generator for a new password. */
  renew: boolean;
  destination: string;
  items: readonly ItemSummary[];
  collections: readonly Collection[];
  searchSlot: HTMLElement | null;
  /** The whole vault has no items. */
  bare: boolean;
  syncStatus: SyncStatus | undefined;
  onImport: () => void;
  onSync: () => void;
  /** Shows an item in the list of all. */
  onOpenItem: (id: string) => void;
  onChanged: () => void;
}) {
  const guard = useVaultGuard();
  const { leave } = useUnsaved();
  // The query, selection, editor and new-vault state, and what a capped or empty list says, are @rightkit/vault-ui's.
  const {
    query, sort, favoritesOnly, editing, newVault, addFailed, searchFailed, shown, current, searched, capped, empty,
    selectedId, setQuery, setSort, setFavoritesOnly, choose, newItem, edit, cancelEdit, saved, askVault, cancelVault, addVault,
  } = useVaultList({ search, guard, destination, items, addCollection: vault.addCollection, onChanged });
  // The item moved to Trash last, with a way back until something else is chosen.
  const [gone, setGone] = useState<ItemSummary>();
  const [undoFailed, setUndoFailed] = useState(false);
  const trashed = (item: ItemSummary) => { setUndoFailed(false); setGone(item); };
  const undo = (item: ItemSummary) => void guard(() => trash.restore(item.id), () => setUndoFailed(true)).then((back) => {
    if (back === undefined) return;
    setGone(undefined);
    onChanged();
    choose(item.id);
  });
  const [tries, setTries] = useState(0);
  // What was just made must be on screen, whatever the list is narrowed to.
  const savedItem = (item?: ItemSummary) => {
    const made = editing === "new";
    if (!item && editing && editing !== "new") trashed(editing);
    saved(item);
    if (!item) return;
    if (itemsIn([item], destination).length === 0) onOpenItem(item.id);
    else if (made) { setQuery(""); setFavoritesOnly(false); }
  };
  const wanted = useRef(first);
  const [renewing, setRenewing] = useState(renew);
  useEffect(() => {
    if (wanted.current === undefined) return;
    choose(wanted.current);
    const item = renew ? items.find((i) => i.id === wanted.current) : undefined;
    if (item) edit(item);
    wanted.current = undefined;
  }, [choose, edit, items, renew]);
  // Asked for once: when that form closes, the next one opens without the generator.
  useEffect(() => (editing === undefined ? undefined : () => setRenewing(false)), [editing]);
  // The panel is open for an item the person chose or saved, and for the editor. The list's own first row is not one.
  const open = editing !== undefined || (current !== undefined && selectedId === current.id);

  const list = useWindowedList({
    count: shown.length,
    rowHeight: ROW_H,
    overscan: OVERSCAN,
    selectedIndex: shown.findIndex((i) => i.id === current?.id),
    onSelect: (index) => { const item = shown[index]; if (item) leave(() => choose(item.id)); },
  });

  const windowed = shown.slice(list.first, list.last);

  return (
    <div className={`grid h-full min-h-0 ${open ? "grid-cols-[minmax(0,1fr)_minmax(320px,420px)]" : "grid-cols-1"}`} data-testid="vault-view">
      {searchSlot ? createPortal(
        <>
          <Input type="search" data-testid="vault-search" autoComplete="off" spellCheck={false} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={T.search} aria-label={L.searchLabel} className="wd-bar-search" />
          <Button variant="primary" size="sm" data-testid="new-item" onClick={() => leave(newItem)}>{T.newItem}</Button>
        </>,
        searchSlot,
      ) : null}
      <section className="flex min-h-0 flex-col" aria-label={L.searchLabel}>
        {bare ? null : <div className="flex flex-wrap items-center gap-2 p-3 pb-2">
          <Select<SortKey> label={L.sortLabel} value={sort} options={SORT_OPTIONS} onChange={setSort} data-testid="vault-sort" />
          <Checkbox label={L.favorites} checked={favoritesOnly} onChange={setFavoritesOnly} />
        </div>}
        {bare ? null : <div className="flex items-center gap-2 px-3 pb-2">
          <Button variant="ghost" size="sm" data-testid="new-vault" onClick={askVault}>{T.newVault}</Button>
          <span className="rp-muted ml-auto text-xs" data-testid="item-count" role="status">{searched ? L.count(shown.length) : L.searching}</span>
        </div>}
        {addFailed ? <div className="px-3 pb-2"><Notice tone="bad" data-testid="vault-notice">{L.addFailed}</Notice></div> : null}
        {gone ? <div className="px-3 pb-2"><Notice tone={undoFailed ? "bad" : "info"} data-testid="item-trashed" action={undoFailed ? undefined : <Button variant="secondary" size="sm" data-testid="item-trash-undo" onClick={() => undo(gone)}>{L.undo}</Button>}>{undoFailed ? L.undoFailed : L.trashed(gone.title)}</Notice></div> : null}
        {searchFailed ? <div className="px-3 pb-2"><Notice tone="bad" data-testid="vault-search-error">{L.failed}</Notice></div> : null}
        {capped ? <div className="rp-muted px-3 pb-2 text-xs">{L.capped}</div> : null}
        {!searched ? null : empty ? (
          bare && empty === "no-items" ? <FirstItems sync={syncStatus} onAdd={newItem} onImport={onImport} onSync={onSync} />
          : empty === "no-items" ? <EmptyState title={T.empty}>{T.emptyBody}</EmptyState> : <EmptyState title={T.noResults}>{T.noResultsBody}</EmptyState>
        ) : (
          <div
            ref={list.ref}
            role="listbox"
            aria-label={L.searchLabel}
            aria-describedby="vault-list-keys"
            data-testid="item-list"
            className="relative min-h-0 flex-1 overflow-y-auto px-2 pb-3"
            onScroll={list.onScroll}
            onKeyDown={list.onKeyDown}
          >
            <span id="vault-list-keys" className="sr-only">{L.keys}</span>
            <div style={{ height: list.totalHeight, position: "relative" }}>
              {windowed.map((item, k) => {
                const index = list.first + k;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={item.id === selectedId}
                    tabIndex={index === list.tabStop ? 0 : -1}
                    aria-posinset={index + 1}
                    aria-setsize={shown.length}
                    data-index={index}
                    data-testid="item-row"
                    data-item-id={item.id}
                    className="rp-row"
                    style={{ position: "absolute", top: index * ROW_H, left: 0, right: 0, height: ROW_H - 4, boxSizing: "border-box" }}
                    onClick={() => leave(() => { setGone(undefined); choose(item.id); })}
                  >
                    <span className="rp-glyph" aria-hidden="true">{item.title.slice(0, 1)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.title}</span>
                      <span className="rp-muted block truncate text-sm">{itemSubtitle(item, KIND_NAMES)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {open ? (
      <aside className="rp-line flex min-h-0 flex-col overflow-y-auto border-l" data-testid="item-panel">
        <div className="flex justify-end px-3 pt-3">
          <Button variant="ghost" size="sm" data-testid="close-item" aria-label={T.cancel} onClick={() => leave(() => { cancelEdit(); choose(""); })}>✕</Button>
        </div>
        {editing ? (
          <ItemForm
            key={`${editing === "new" ? "new" : editing.id}:${tries}`}
            item={editing === "new" ? undefined : editing}
            collections={collections}
            destination={destination}
            renew={renewing}
            onCancel={cancelEdit}
            onSaved={savedItem}
            onRetry={() => setTries((n) => n + 1)}
          />
        ) : current ? (
          <ItemDetail
            item={current}
            collections={collections}
            onEdit={() => edit(current)}
            onChanged={onChanged}
            onTrashed={() => { trashed(current); choose(""); onChanged(); }}
          />
        ) : null}
      </aside>
      ) : null}

      {newVault ? <PromptDialog title={T.newVault} label={T.vaultName} confirmLabel={T.create} cancelLabel={T.cancel} validate={(v) => (vaultNameReady(v) ? null : T.vaultName)} onSubmit={(name) => void addVault(name)} onCancel={cancelVault} /> : null}
    </div>
  );
}
