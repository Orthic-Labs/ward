import { useState, useSyncExternalStore, type ReactNode } from "react";
import { createItemPane, describedGuard, firstCollection, LIMITS, searchSource, type SearchHit } from "@rightkit/vault-web";
import { useDefaultCollection, useVaultSearch } from "@rightkit/vault-ui";
import Generator from "./Generator";
import { COPY } from "./copy";
import ItemForm from "./ItemForm";
import ItemView from "./ItemView";
import { messageOf, useSession } from "./session";
import { IconKey, IconPlus } from "./WardChrome";

const V = COPY.vault;
/** The collections are read by `firstCollection`; the view holds none. */
const NO_COLLECTIONS: [] = [];

/**
 * The vault list, search and item pane. The list holds ids and row text from the worker's search; nothing else about
 * an item is held on this side until one is opened, and a secret only when a person reveals or copies it. `emptyIntro` is
 * shown above the list only while the vault has no items and nothing is being searched for.
 */
export default function VaultScreen({ emptyIntro }: { emptyIntro?: ReactNode }) {
  const { call } = useSession();
  const [query, setQuery] = useState("");
  const [pane] = useState(() => createItemPane({ call, describe: messageOf }));
  const [search] = useState(() => searchSource(call));
  const [guard] = useState(() => describedGuard(messageOf));
  const [defaults] = useState(() => firstCollection(call, pane.fail));
  const { mode, selected, version, error: paneError } = useSyncExternalStore(pane.subscribe, pane.getState);
  const found = useVaultSearch<SearchHit>({ search, guard, request: { text: query, sort: "relevance", favoritesOnly: false }, delayMs: 120, revision: version });
  const [collection] = useDefaultCollection(defaults, NO_COLLECTIONS);
  const hits = found.hits ?? [];
  const error = paneError || found.error;

  return (
    <>
    {emptyIntro !== undefined && found.hits !== undefined && hits.length === 0 && query === "" ? emptyIntro : null}
    <div className="rp-split">
      <nav className="rp-list" aria-label={COPY.web.results}>
        <input className="rp-search" type="search" data-testid="vault-search" placeholder={COPY.web.search} aria-label={V.search} value={query} onChange={(e) => { pane.clearError(); setQuery(e.target.value); }} maxLength={LIMITS.queryChars} autoComplete="off" />
        <div className="rp-row-plain">
          <button className="rp-btn rp-grow" data-variant="primary" data-testid="new-item" disabled={collection === ""} onClick={pane.create}>
            <IconPlus className="rp-ico-sm" />
            {COPY.web.newItem}
          </button>
          <button className="rp-btn" onClick={pane.generator}>{V.generator}</button>
        </div>
        {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
        <p className="rp-faint rp-small" aria-live="polite">{COPY.web.showing(hits.length)}</p>
        {hits.length === 0 ? (
          <div className="rp-empty">
            <span className="rp-empty-icon"><IconKey /></span>
            <strong>{query ? V.noResults : V.empty}</strong>
            <span className="rp-muted rp-small">{query ? V.noResultsBody : V.emptyBody}</span>
          </div>
        ) : (
          <ul role="listbox" aria-label={COPY.web.results} className="rp-rows">
            {hits.map((h) => (
              <li key={h.id} role="option" aria-selected={h.id === selected}>
                <button className="rp-row" aria-selected={h.id === selected} onClick={() => pane.select(h.id)}>
                  <span className="rp-glyph" aria-hidden="true">{(h.title[0] ?? "?").toUpperCase()}</span>
                  <span className="rp-grow"><span className="rp-block">{h.title}</span><span className="rp-block rp-muted rp-small">{h.username ?? h.origin ?? ""}</span></span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </nav>
      <section className="rp-pane">
        {mode.kind === "new" && collection !== "" ? <ItemForm collection={collection} onSaved={pane.saved} onCancel={pane.close} /> : null}
        {mode.kind === "edit" ? <ItemForm item={mode.item} collection={mode.item.collection} onSaved={pane.saved} onCancel={pane.close} /> : null}
        {mode.kind === "generator" ? <Generator onClose={pane.close} /> : null}
        {mode.kind === "delete" ? (
          <div className="rp-stack" role="alertdialog" aria-label={V.deleteTitle}>
            <h2>{V.deleteTitle}</h2>
            <p className="rp-muted">{V.deleteBody}</p>
            <div className="rp-row-plain">
              <button className="rp-btn" data-variant="danger" onClick={() => void pane.remove()}>{COPY.web.deleteConfirm}</button>
              <button className="rp-btn" data-variant="ghost" onClick={pane.close}>{V.cancel}</button>
            </div>
          </div>
        ) : null}
        {mode.kind === "view" && selected !== undefined ? <ItemView id={selected} revisionKey={version} onEdit={pane.edit} onDelete={pane.confirmDelete} /> : null}
        {mode.kind === "view" && selected === undefined ? (
          <div className="rp-empty">
            <span className="rp-empty-icon"><IconKey /></span>
            <strong>{V.select}</strong>
            <span className="rp-muted rp-small">{V.selectBody}</span>
          </div>
        ) : null}
      </section>
    </div>
    </>
  );
}
