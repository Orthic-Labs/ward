import { useEffect, useMemo, useRef, useState } from "react";
import { CommandPalette, useToast, type Command } from "@rightkit/react-shell/react";
import { COPY } from "../copy";
import { LIST } from "../copy/list";
import { copySecret, copyText } from "../lib/clipboard";
import { hostOf, kindLabel, primarySecretField, type ItemSummary } from "@rightkit/vault-ui";
import { KIND_NAMES, search, vault } from "../lib/clients";
import { useVaultGuard } from "../lib/session";

const T = COPY.quick;
const L = LIST.quick;
/** Hits asked of the engine for each query. The palette shows 12 rows of them. */
const HITS = 50;
/** Typing settles before the engine is asked, so a fast typist sends one search, not one per key. */
const SETTLE_MS = 120;

/** The engine has already ranked and limited the hits, so the palette must not filter them a second time. */
const keepRanked = (commands: readonly Command[], _query: string, limit: number): readonly Command[] => commands.slice(0, limit);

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
  const [hits, setHits] = useState<readonly ItemSummary[]>([]);
  const [status, setStatus] = useState<"searching" | "ready" | "failed">("searching");
  const latest = useRef(0);

  useEffect(() => {
    const mine = ++latest.current;
    setStatus("searching");
    const timer = window.setTimeout(() => {
      void (async () => {
        const found = await guard(() => search.items({ text: query, sort: "relevance", favoritesOnly: false, limit: HITS }), () => setStatus("failed"));
        if (mine !== latest.current || found === undefined) return;
        setHits(found);
        setStatus("ready");
      })();
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [query, guard]);

  const commands = useMemo<Command[]>(() => {
    const failed = () => toast(L.actionFailed, "error");
    const rows: Command[] = [];
    for (const item of hits) {
      const keywords = [item.username ?? "", ...item.origins.map(hostOf)].filter(Boolean);
      const sublabel = item.username ?? (item.origins[0] ? hostOf(item.origins[0]) : kindLabel(item.kind, KIND_NAMES));
      const secret = primarySecretField(item);
      if (secret) {
        rows.push({
          id: `qa-secret:${item.id}`, label: item.title, sublabel, keywords, group: T.copyPassword, kind: kindLabel(item.kind, KIND_NAMES),
          run: () => void guard(async () => { await copySecret(() => vault.reveal(item.id, secret)); toast(T.copied, "success"); }, failed),
        });
      }
      if (item.username) {
        const username = item.username;
        rows.push({
          id: `qa-user:${item.id}`, label: item.title, sublabel: username, keywords, group: T.copyUsername, kind: kindLabel(item.kind, KIND_NAMES),
          run: () => void guard(async () => { await copyText(username); toast(T.copiedPlain, "success"); }, failed),
        });
      }
    }
    return rows;
  }, [hits, guard, toast]);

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
