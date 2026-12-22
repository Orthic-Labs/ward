// Search over the vault, as the engine answers it (`vault.search`). The engine does the matching, the filtering and the
// ordering; this file only names the request. Results are item summaries: no secret values.
import { engineCall } from "./engine";
import type { ItemKind, ItemSummary } from "./vault";

/** How the engine orders hits. `relevance` is the engine's default; equal scores fall back to title order. */
export type SortKey = "relevance" | "title" | "updated" | "revision";

export const SORT_KEYS: readonly SortKey[] = ["relevance", "title", "updated", "revision"];

/** The most hits one search returns. The engine caps any larger limit at this value. */
export const SEARCH_LIMIT = 10_000;

export interface SearchRequest {
  /** Words that must all be found in the title, user name, websites and type. Empty lists every item that passes the filters. */
  text: string;
  sort: SortKey;
  favoritesOnly: boolean;
  /** Keep only items in this collection. Omitted keeps every collection. */
  collection?: string;
  /** Keep only items of these kinds. Omitted or empty keeps every kind. */
  kinds?: readonly ItemKind[];
  /** Most hits to return. Omitted means `SEARCH_LIMIT`. */
  limit?: number;
}

/** Filters that a sidebar destination implies: one collection, one kind, or everything. */
export function scopeFor(destination: string): Pick<SearchRequest, "collection" | "kinds"> {
  if (destination.startsWith("vault:")) return { collection: destination.slice("vault:".length) };
  if (destination.startsWith("kind:")) return { kinds: [destination.slice("kind:".length) as ItemKind] };
  return {};
}

/** One search through the engine. The caller decides which reply is current (see `latest` in VaultView). */
export async function searchItems(request: SearchRequest): Promise<readonly ItemSummary[]> {
  const query: Record<string, unknown> = {
    text: request.text,
    sort: request.sort,
    favorites_only: request.favoritesOnly,
    kinds: request.kinds ?? [],
    limit: request.limit ?? SEARCH_LIMIT,
  };
  if (request.collection !== undefined) query.collection = request.collection;
  return (await engineCall<{ items: ItemSummary[] }>("vault.search", { query })).items;
}
