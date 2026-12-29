import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createItemPane, firstCollection, type BrowsePage, type ItemKind } from "@rightkit/vault-web";
import { useDefaultCollection } from "@rightkit/vault-ui";
import Generator from "./Generator";
import { COPY } from "./copy";
import ItemForm from "./ItemForm";
import ItemView from "./ItemView";
import { messageOf, useSession } from "./session";
import { IconKey } from "./WardChrome";

const V = COPY.vault;
const W = COPY.web;
/** The collections are read by `firstCollection`; the view holds none. */
const NO_COLLECTIONS: [] = [];

export type ItemPaneControl = ReturnType<typeof createItemPane>;
export const useItemPane = (call: Parameters<typeof createItemPane>[0]["call"]): ItemPaneControl =>
  useState(() => createItemPane({ call, describe: messageOf }))[0];

/**
 * Item types as tabs above one list, the open item in a panel on the right. What each tab counts, what a search matches
 * and the order of the rows are the vault core's answer (`browse`); this draws it.
 */
export default function VaultScreen({
  pane,
  query,
  folder,
  onPage,
  emptyIntro,
}: {
  pane: ItemPaneControl;
  query: string;
  folder: string | undefined;
  onPage: (page: BrowsePage) => void;
  emptyIntro?: ReactNode;
}) {
  const { call, revision, changed } = useSession();
  const [kind, setKind] = useState<ItemKind | null>(null);
  const [page, setPage] = useState<BrowsePage>();
  const [loadError, setLoadError] = useState("");
  const [defaults] = useState(() => firstCollection(call, pane.fail));
  const { mode, selected, version, error: paneError } = useSyncExternalStore(pane.subscribe, pane.getState);
  const [collection] = useDefaultCollection(defaults, NO_COLLECTIONS);

  useEffect(() => {
    let active = true;
    void call("browse", { text: query, ...(kind === null ? {} : { kind }), ...(folder === undefined ? {} : { collection: folder }) }).then(
      (next) => {
        if (!active) return;
        setPage(next);
        setLoadError("");
        onPage(next);
      },
      (e: unknown) => { if (active) setLoadError(messageOf(e)); },
    );
    return () => { active = false; };
  }, [call, query, kind, folder, version, revision, onPage]);

  const error = paneError || loadError;
  const folderName = (id: string) => page?.folders.find((f) => f.id === id)?.name ?? "";
  const open = mode.kind === "new" || mode.kind === "edit" || mode.kind === "generator" || mode.kind === "delete" || (mode.kind === "view" && selected !== undefined);

  return (
    <div className="wd-vault" data-open={open}>
      <section className="wd-list" aria-label={W.results}>
        {emptyIntro !== undefined && page?.total === 0 ? emptyIntro : null}
        <div className="wd-tabs" role="tablist">
          {page?.tabs.map((tab) => (
            <button key={tab.kind ?? "all"} role="tab" aria-selected={tab.kind === kind} className="wd-tab" onClick={() => setKind(tab.kind)}>
              {tab.kind === null ? W.allItems : COPY.nav[tab.kind]}
              <span className="wd-count">{tab.count}</span>
            </button>
          ))}
        </div>
        {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
        {page !== undefined && page.rows.length === 0 ? (
          <div className="rp-empty">
            <span className="rp-empty-icon"><IconKey /></span>
            <strong>{query ? V.noResults : V.empty}</strong>
            <span className="rp-muted rp-small">{query ? V.noResultsBody : V.emptyBody}</span>
          </div>
        ) : (
          <div className="wd-rows">
            <div className="wd-row wd-head" aria-hidden="true"><span /><span>{W.columnTitle}</span><span className="wd-folder">{W.columnFolder}</span></div>
            <ul role="listbox" aria-label={W.results}>
              {page?.rows.map((row) => (
                <li key={row.id} role="option" aria-selected={row.id === selected}>
                  <button className="wd-row" aria-selected={row.id === selected} onClick={() => pane.select(row.id)}>
                    <span className="rp-glyph" aria-hidden="true">{(row.title[0] ?? "?").toUpperCase()}</span>
                    <span className="wd-cell"><span className="rp-block">{row.title}</span><span className="rp-block rp-muted rp-small">{row.username ?? row.origin ?? ""}</span></span>
                    <span className="wd-folder rp-muted">{folderName(row.collection)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {page !== undefined && page.more > 0 ? <p className="rp-faint rp-small">{W.more(page.more)}</p> : null}
      </section>
      {open ? (
        <aside className="wd-panel">
          <div className="wd-panel-bar"><button className="rp-btn rp-btn-sm" data-variant="ghost" onClick={pane.close}>{W.close}</button></div>
          {mode.kind === "new" && collection !== "" ? <ItemForm collection={folder ?? collection} onSaved={(item) => { pane.saved(item); changed(); }} onCancel={pane.close} /> : null}
          {mode.kind === "edit" ? <ItemForm item={mode.item} collection={mode.item.collection} onSaved={(item) => { pane.saved(item); changed(); }} onCancel={pane.close} /> : null}
          {mode.kind === "generator" ? <Generator onClose={pane.close} /> : null}
          {mode.kind === "delete" ? (
            <div className="rp-stack" role="alertdialog" aria-label={V.deleteTitle}>
              <h2>{V.deleteTitle}</h2>
              <p className="rp-muted">{V.deleteBody}</p>
              <div className="rp-row-plain">
                <button className="rp-btn" data-variant="danger" onClick={() => void pane.remove().then(changed)}>{W.deleteConfirm}</button>
                <button className="rp-btn" data-variant="ghost" onClick={pane.close}>{V.cancel}</button>
              </div>
            </div>
          ) : null}
          {mode.kind === "view" && selected !== undefined ? <ItemView id={selected} revisionKey={version + revision} onEdit={pane.edit} onDelete={pane.confirmDelete} /> : null}
        </aside>
      ) : null}
    </div>
  );
}
