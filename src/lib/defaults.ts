// Account defaults, as the engine serves them (`vault.defaults.*`, window-only): the collection new items go to, and the
// card and identity items that fill payment and address forms. An absent field means none.
import { engineCall } from "./engine";
import type { Collection } from "./vault";

export interface AccountDefaults {
  collection?: string;
  card?: string;
  identity?: string;
}

export const defaults = {
  get: () => engineCall<AccountDefaults>("vault.defaults.get"),
  /** Sends every field; null clears one. The engine refuses an item or collection it reserves for agents. */
  set: (next: AccountDefaults) =>
    engineCall<AccountDefaults>("vault.defaults.set", {
      collection: next.collection ?? null,
      card: next.card ?? null,
      identity: next.identity ?? null,
    }),
};

/** Where a new item goes: the default collection while it exists, else the first one. */
export async function newItemCollection(collections: readonly Collection[]): Promise<string | undefined> {
  const { collection } = await defaults.get();
  return collections.some((c) => c.id === collection) ? collection : collections[0]?.id;
}
