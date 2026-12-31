import { useEffect, useState } from "react";
import { useToast } from "@rightkit/react-shell/react";
import { COPY } from "../copy";
import { LIST } from "../copy/list";
import { FIELD_LABELS } from "../copy/form";
import { copySecret, copyText } from "../lib/clipboard";
import { useVaultGuard, fieldLabel, hostOf, kindLabel, primarySecretField, useQuickAccessSearch, type ItemSummary } from "@rightkit/vault-ui";
import { KIND_NAMES, search, vault } from "../lib/clients";

const T = COPY.quick;
const L = LIST.quick;

/** How many hits the panel shows at once. */
const SHOWN = 6;

/**
 * Quick access, drawn as mockup D2: a search over one list of items, and the keys that act on the chosen one along the
 * bottom. The query goes to `vault.search` and rows are built from the hits only (summaries, no secrets); a key asks the
 * engine for that one secret and copies it with the timed clear. Opened by the system-wide shortcut, Ctrl/Cmd+Shift+K or
 * the titlebar button. Filling into the app in front is not built, so no key claims to.
 */
export default function QuickAccess({ onClose }: { onClose: () => void }) {
  const guard = useVaultGuard();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const { hits, status } = useQuickAccessSearch({ search, guard, query });
  const rows = (hits ?? []).slice(0, SHOWN);
  const chosen = rows[at];
  // What Return copies: the password where there is one, else the item's first secret, by its name.
  const returns = chosen ? primarySecretField(chosen) : "password";
  useEffect(() => setAt(0), [query]);

  const act = (work: () => Promise<void>, said: string) =>
    void guard(async () => { await work(); toast(said, "info"); onClose(); }, () => toast(L.actionFailed, "error"));
  const password = (item: ItemSummary) => {
    const field = primarySecretField(item);
    if (field) act(() => copySecret(() => vault.reveal(item.id, field)), T.copiedField(fieldLabel(field, FIELD_LABELS)));
    else toast(T.noSecret, "info");
  };
  const username = (item: ItemSummary) => {
    const name = item.username;
    if (name) act(() => copyText(name), T.copiedPlain);
    else toast(T.noUsername, "info");
  };
  const code = (item: ItemSummary) => {
    if (item.codes.totp) act(() => copySecret(async () => (await vault.totp(item.id)).code), T.copied);
    else toast(T.noCode, "info");
  };

  const keys = (event: React.KeyboardEvent) => {
    const command = event.metaKey || event.ctrlKey;
    const letter = event.key.toLowerCase();
    // Escape is the panel's, wherever the focus is.
    if (event.key === "Escape") return;
    // The field is the only stop: Tab would leave the panel for the window behind it.
    if (event.key === "Tab") { /* stays */ }
    else if (event.key === "ArrowDown") setAt((n) => Math.max(0, Math.min(n + 1, rows.length - 1)));
    else if (event.key === "ArrowUp") setAt((n) => Math.max(n - 1, 0));
    else if (chosen && event.key === "Enter") password(chosen);
    else if (chosen && command && letter === "c") (event.shiftKey ? username : password)(chosen);
    else if (chosen && command && letter === "t") code(chosen);
    else return;
    event.preventDefault();
  };

  return (
    <div className="qa-veil rk-clear-caption" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="qa-panel" role="dialog" aria-modal="true" aria-label={T.title} data-testid="quick-access-panel" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <input className="qa-input" autoFocus autoComplete="off" spellCheck={false} data-testid="quick-access-search" role="combobox" aria-expanded={rows.length > 0} aria-controls="quick-access-list" aria-autocomplete="list" aria-activedescendant={chosen ? `quick-access-${chosen.id}` : undefined} placeholder={T.placeholder} aria-label={T.placeholder} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={keys} />
        <div id="quick-access-list" className="qa-list" role="listbox" aria-label={T.results}>
          <div className="qa-heading">{T.results}</div>
          {rows.length === 0 ? (
            <p className="rp-muted px-3 py-2 text-sm">{status === "failed" ? L.failed : status === "searching" ? L.searching : T.empty}</p>
          ) : rows.map((item, index) => (
            <button key={item.id} id={`quick-access-${item.id}`} tabIndex={-1} type="button" role="option" aria-selected={index === at} className="rp-row" data-testid="quick-access-row" onMouseEnter={() => setAt(index)} onClick={() => password(item)}>
              <span className="rp-glyph" aria-hidden="true">{item.title.slice(0, 1)}</span>
              <span className="truncate font-medium">{item.title}</span>
              <span className="rp-muted truncate text-sm">{[kindLabel(item.kind, KIND_NAMES), item.origins[0] ? hostOf(item.origins[0]) : item.username].filter(Boolean).join(" · ")}</span>
              {index === at ? <span className="qa-hint rp-mono">{T.returnHint}</span> : null}
            </button>
          ))}
        </div>
        <div className="qa-keys">
          <span data-testid="quick-access-returns"><kbd>↩</kbd> {returns ? fieldLabel(returns, FIELD_LABELS) : T.noSecret}</span>
          <span><kbd>⇧⌘C</kbd> {T.keyUsername}</span>
          <span><kbd>⌘T</kbd> {T.keyCode}</span>
          <span><kbd>esc</kbd> {T.keyClose}</span>
        </div>
      </div>
    </div>
  );
}
