import { useState } from "react";
import { Button, Checkbox, EmptyState, Input, Notice, PromptDialog, Select } from "@rightkit/react-shell/react";
import { useWindowedList } from "@rightkit/platform-ui/headless";
import { COPY } from "../copy";
import { LIST } from "../copy/list";
import { kindLabel, SORT_KEYS, useVaultList, type SortKey, type Collection, type ItemSummary } from "@rightkit/vault-ui";
import { KIND_NAMES, search, vault } from "../lib/clients";
import { useVaultGuard } from "../lib/session";
import GeneratorDialog from "./GeneratorDialog";
import ItemDetail from "./ItemDetail";
import ItemForm from "./ItemForm";

const T = COPY.vault;
const L = LIST.list;
/** Height of one row in the list, in pixels. Rows are placed by index, so only the rows in view exist in the page. */
const ROW_H = 60;
/** Rows drawn above and below the visible part, so a quick scroll does not show blank space. */
const OVERSCAN = 8;
/** Typing settles before the engine is asked, so a fast typist sends one search, not one per key. */
const SETTLE_MS = 150;
const SORT_OPTIONS = SORT_KEYS.map((key) => ({ value: key, label: L.sort[key] }));

/**
 * List and detail panes inside the shell plane. The list is the engine's answer to `vault.search` for this destination
 * and the search text, sort and favorites filter; replies to an earlier request are dropped. The list is windowed, so
 * 10,000 hits cost only the rows in view. The detail pane is ItemDetail; nothing here reads a secret.
 *
 * `items` is the vault's item summaries. The list does not come from it: a new array means the vault changed, so the
 * search is asked again.
 */
export default function VaultView({ destination, items, collections, onChanged }: {
  destination: string;
  items: readonly ItemSummary[];
  collections: readonly Collection[];
  onChanged: () => void;
}) {
  const guard = useVaultGuard();
  // The query, selection, editor and new-vault state, and what a capped or empty list says, are @rightkit/vault-ui's.
  const {
    query, sort, favoritesOnly, editing, newVault, addFailed, searchFailed, shown, current, searched, capped, empty, detail,
    setQuery, setSort, setFavoritesOnly, choose, newItem, edit, cancelEdit, saved, askVault, cancelVault, addVault,
  } = useVaultList({ search, guard, destination, items, settleMs: SETTLE_MS, addCollection: vault.addCollection, onChanged });
  const [generator, setGenerator] = useState(false);

  const list = useWindowedList({
    count: shown.length,
    rowHeight: ROW_H,
    overscan: OVERSCAN,
    selectedIndex: shown.findIndex((i) => i.id === current?.id),
    onSelect: (index) => { const item = shown[index]; if (item) choose(item.id); },
  });

  const windowed = shown.slice(list.first, list.last);

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(260px,340px)_1fr]" data-testid="vault-view">
      <section className="rp-line flex min-h-0 flex-col border-r" aria-label={L.searchLabel}>
        <div className="flex items-center gap-2 p-3">
          <Input type="search" data-testid="vault-search" autoComplete="off" spellCheck={false} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={T.search} aria-label={L.searchLabel} className="min-w-0 flex-1" />
          <Button variant="primary" size="sm" data-testid="new-item" onClick={newItem}>{T.newItem}</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-3 pb-2">
          <Select<SortKey> label={L.sortLabel} value={sort} options={SORT_OPTIONS} onChange={setSort} data-testid="vault-sort" />
          <Checkbox label={L.favorites} checked={favoritesOnly} onChange={setFavoritesOnly} />
        </div>
        <div className="flex items-center gap-2 px-3 pb-2">
          <Button variant="ghost" size="sm" data-testid="new-vault" onClick={askVault}>{T.newVault}</Button>
          <Button variant="ghost" size="sm" data-testid="open-generator" onClick={() => setGenerator(true)}>{T.generator}</Button>
          <span className="rp-muted ml-auto text-xs" data-testid="item-count" role="status">{searched ? L.count(shown.length) : L.searching}</span>
        </div>
        {addFailed ? <div className="px-3 pb-2"><Notice tone="bad" data-testid="vault-notice">{L.addFailed}</Notice></div> : null}
        {searchFailed ? <div className="px-3 pb-2"><Notice tone="bad" data-testid="vault-search-error">{L.failed}</Notice></div> : null}
        {capped ? <div className="rp-muted px-3 pb-2 text-xs">{L.capped}</div> : null}
        {!searched ? null : empty ? (
          empty === "no-items" ? <EmptyState title={T.empty}>{T.emptyBody}</EmptyState> : <EmptyState title={T.noResults}>{T.noResultsBody}</EmptyState>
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
                    aria-selected={item.id === current?.id}
                    tabIndex={index === list.tabStop ? 0 : -1}
                    aria-posinset={index + 1}
                    aria-setsize={shown.length}
                    data-index={index}
                    data-testid="item-row"
                    data-item-id={item.id}
                    className="rp-row"
                    style={{ position: "absolute", top: index * ROW_H, left: 0, right: 0, height: ROW_H - 4, boxSizing: "border-box" }}
                    onClick={() => choose(item.id)}
                  >
                    <span className="rp-glyph" aria-hidden="true">{item.title.slice(0, 1)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.title}</span>
                      <span className="rp-muted block truncate text-sm">{item.username ?? kindLabel(item.kind, KIND_NAMES)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <section className="min-h-0 overflow-y-auto p-6" aria-live="polite">
        {editing ? (
          <ItemForm
            key={editing === "new" ? "new" : editing.id}
            item={editing === "new" ? undefined : editing}
            collections={collections}
            onCancel={cancelEdit}
            onSaved={saved}
          />
        ) : !current ? (
          <EmptyState title={T.select}>{detail === "searching" ? L.searching : detail === "no-items" ? T.emptyBody : L.detailEmpty}</EmptyState>
        ) : (
          <ItemDetail
            item={current}
            collections={collections}
            onEdit={() => edit(current)}
            onChanged={onChanged}
          />
        )}
      </section>

      {newVault ? <PromptDialog title={T.newVault} label={T.vaultName} confirmLabel={T.create} cancelLabel={T.cancel} validate={(v) => (v.trim() === "" ? T.vaultName : null)} onSubmit={(name) => void addVault(name)} onCancel={cancelVault} /> : null}
      {generator ? <GeneratorDialog onClose={() => setGenerator(false)} /> : null}
    </div>
  );
}
