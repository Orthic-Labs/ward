import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button, Checkbox, EmptyState, Input, Notice, PromptDialog, Select } from "@rightkit/react-shell/react";
import { COPY } from "../copy";
import { LIST } from "../copy/list";
import { kindLabel, scopeFor, SEARCH_LIMIT, SORT_KEYS, type SortKey, type Collection, type ItemSummary } from "@rightkit/vault-ui";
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
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("relevance");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [hits, setHits] = useState<readonly ItemSummary[] | undefined>();
  const [searchError, setSearchError] = useState("");
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [editing, setEditing] = useState<ItemSummary | "new" | undefined>();
  const [newVault, setNewVault] = useState(false);
  const [generator, setGenerator] = useState(false);
  const [notice, setNotice] = useState("");
  const [scrollTop, setScrollTop] = useState(0);
  const [viewHeight, setViewHeight] = useState(600);
  const listRef = useRef<HTMLDivElement>(null);
  const latest = useRef(0);
  const pendingFocus = useRef<number | undefined>(undefined);

  // The search. Each run takes a ticket; a reply that is not the newest ticket is dropped, and a run that is
  // overtaken before it starts is cancelled by the cleanup.
  useEffect(() => {
    const mine = ++latest.current;
    setSearchError("");
    const timer = window.setTimeout(() => {
      void (async () => {
        const found = await guard(() => search.items({ text: query, sort, favoritesOnly, ...scopeFor(destination) }), () => setSearchError(L.failed));
        if (mine !== latest.current || found === undefined) return;
        setHits(found);
      })();
    }, query.trim() === "" ? 0 : SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [guard, destination, query, sort, favoritesOnly, items]);

  const shown = hits ?? [];
  const current = shown.find((i) => i.id === selectedId) ?? shown[0];
  const listShown = shown.length > 0;

  // Measure the list's height so the window covers the visible rows.
  useEffect(() => {
    const box = listRef.current;
    if (!box) return;
    const measure = () => setViewHeight(box.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [listShown]);

  // Keyboard moves can target a row that is not drawn yet. Scroll it into view, then focus it once it exists.
  useEffect(() => {
    const index = pendingFocus.current;
    const box = listRef.current;
    if (index === undefined || !box) return;
    const top = index * ROW_H;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + ROW_H > box.scrollTop + box.clientHeight) box.scrollTop = top + ROW_H - box.clientHeight;
    const row = box.querySelector<HTMLElement>(`[data-index="${index}"]`);
    if (row) { pendingFocus.current = undefined; row.focus(); }
  });

  const choose = (id: string) => {
    setSelectedId(id);
    setEditing(undefined);
    setNotice("");
  };

  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (shown.length === 0) return;
    const at = Math.max(0, shown.findIndex((i) => i.id === current?.id));
    const page = Math.max(1, Math.floor(viewHeight / ROW_H) - 1);
    let next: number | undefined;
    if (e.key === "ArrowDown") next = Math.min(shown.length - 1, at + 1);
    else if (e.key === "ArrowUp") next = Math.max(0, at - 1);
    else if (e.key === "PageDown") next = Math.min(shown.length - 1, at + page);
    else if (e.key === "PageUp") next = Math.max(0, at - page);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = shown.length - 1;
    if (next === undefined) return;
    e.preventDefault();
    choose(shown[next].id);
    pendingFocus.current = next;
  };

  const addVault = (name: string) => {
    setNewVault(false);
    void guard(async () => { await vault.addCollection(name.trim()); onChanged(); }, () => setNotice(L.addFailed));
  };

  const first = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
  const last = Math.min(shown.length, Math.ceil((scrollTop + viewHeight) / ROW_H) + OVERSCAN);
  const windowed = shown.slice(first, last);
  // One Tab stop for the whole list: the selected row, or the first one in view when that is scrolled away.
  const at = shown.findIndex((i) => i.id === current?.id);
  const tabStop = at >= first && at < last ? at : Math.min(shown.length - 1, Math.ceil(scrollTop / ROW_H));
  const capped = shown.length >= SEARCH_LIMIT && items.length > shown.length;

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(260px,340px)_1fr]" data-testid="vault-view">
      <section className="rp-line flex min-h-0 flex-col border-r" aria-label={L.searchLabel}>
        <div className="flex items-center gap-2 p-3">
          <Input type="search" data-testid="vault-search" autoComplete="off" spellCheck={false} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={T.search} aria-label={L.searchLabel} className="min-w-0 flex-1" />
          <Button variant="primary" size="sm" data-testid="new-item" onClick={() => { setEditing("new"); setNotice(""); }}>{T.newItem}</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-3 pb-2">
          <Select<SortKey> label={L.sortLabel} value={sort} options={SORT_OPTIONS} onChange={setSort} data-testid="vault-sort" />
          <Checkbox label={L.favorites} checked={favoritesOnly} onChange={setFavoritesOnly} />
        </div>
        <div className="flex items-center gap-2 px-3 pb-2">
          <Button variant="ghost" size="sm" data-testid="new-vault" onClick={() => setNewVault(true)}>{T.newVault}</Button>
          <Button variant="ghost" size="sm" data-testid="open-generator" onClick={() => setGenerator(true)}>{T.generator}</Button>
          <span className="rp-muted ml-auto text-xs" data-testid="item-count" role="status">{hits === undefined ? L.searching : L.count(shown.length)}</span>
        </div>
        {notice ? <div className="px-3 pb-2"><Notice tone="bad" data-testid="vault-notice">{notice}</Notice></div> : null}
        {searchError ? <div className="px-3 pb-2"><Notice tone="bad" data-testid="vault-search-error">{searchError}</Notice></div> : null}
        {capped ? <div className="rp-muted px-3 pb-2 text-xs">{L.capped}</div> : null}
        {hits === undefined ? null : shown.length === 0 ? (
          items.length === 0 ? <EmptyState title={T.empty}>{T.emptyBody}</EmptyState> : <EmptyState title={T.noResults}>{T.noResultsBody}</EmptyState>
        ) : (
          <div
            ref={listRef}
            role="listbox"
            aria-label={L.searchLabel}
            aria-describedby="vault-list-keys"
            data-testid="item-list"
            className="relative min-h-0 flex-1 overflow-y-auto px-2 pb-3"
            onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
            onKeyDown={onListKey}
          >
            <span id="vault-list-keys" className="sr-only">{L.keys}</span>
            <div style={{ height: shown.length * ROW_H, position: "relative" }}>
              {windowed.map((item, k) => {
                const index = first + k;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={item.id === current?.id}
                    tabIndex={index === tabStop ? 0 : -1}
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
            onCancel={() => setEditing(undefined)}
            onSaved={(saved) => { setEditing(undefined); setSelectedId(saved?.id); onChanged(); }}
          />
        ) : !current ? (
          <EmptyState title={T.select}>{hits === undefined ? L.searching : items.length === 0 ? T.emptyBody : L.detailEmpty}</EmptyState>
        ) : (
          <ItemDetail
            item={current}
            collections={collections}
            onEdit={() => { setEditing(current); setNotice(""); }}
            onChanged={onChanged}
          />
        )}
      </section>

      {newVault ? <PromptDialog title={T.newVault} label={T.vaultName} confirmLabel={T.create} cancelLabel={T.cancel} validate={(v) => (v.trim() === "" ? T.vaultName : null)} onSubmit={addVault} onCancel={() => setNewVault(false)} /> : null}
      {generator ? <GeneratorDialog onClose={() => setGenerator(false)} /> : null}
    </div>
  );
}
