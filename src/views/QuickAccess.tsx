import { useMemo, useState } from "react";
import { CommandPalette, useToast } from "@rightkit/react-shell/react";
import { COPY } from "../copy";
import { LIST } from "../copy/list";
import { copySecret, copyText } from "../lib/clipboard";
import { keepRanked, quickAccessCommands, useVaultSearch } from "@rightkit/vault-ui";
import { KIND_NAMES, search, vault } from "../lib/clients";
import { useVaultGuard } from "../lib/session";

const T = COPY.quick;
const L = LIST.quick;
/** Hits asked of the engine for each query. The palette shows 12 rows of them. */
const HITS = 50;
/** Typing settles before the engine is asked, so a fast typist sends one search, not one per key. */
const SETTLE_MS = 120;

/**
 * Compact search-and-copy over the shell's own command palette. The query goes to `vault.search`, and rows are built
 * from the hits only (summaries, no secrets). Choosing a row asks the engine for that one secret, copies it with the
 * timed clear and shows nothing. Replies to an older query are dropped. Opened by Ctrl/Cmd+Shift+K or the titlebar
 * button; an in-window surface only (the global hotkey and fill into other apps are W2-07).
 */
export default function QuickAccess({ onClose }: { onClose: () => void }) {
  const guard = useVaultGuard();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const { hits, status } = useVaultSearch({ search, guard, request: { text: query, sort: "relevance", favoritesOnly: false, limit: HITS }, delayMs: SETTLE_MS });

  const commands = useMemo(() => quickAccessCommands(
    hits ?? [],
    { secretGroup: T.copyPassword, usernameGroup: T.copyUsername, kindNames: KIND_NAMES },
    {
      guard,
      reveal: vault.reveal,
      copySecret,
      copyText,
      copied: (what) => toast(what === "secret" ? T.copied : T.copiedPlain, "success"),
      failed: () => toast(L.actionFailed, "error"),
    },
  ), [hits, guard, toast]);

  return (
    <CommandPalette
      commands={commands}
      query={query}
      onQueryChange={setQuery}
      rank={keepRanked}
      onClose={onClose}
      limit={12}
      paletteWidth={560}
      groupOrder={[T.copyPassword, T.copyUsername]}
      labels={{ title: T.title, placeholder: T.placeholder, empty: status === "failed" ? L.failed : status === "searching" ? L.searching : T.empty, results: T.results }}
    />
  );
}
