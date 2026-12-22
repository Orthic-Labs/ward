// Helpers over item summaries, and the trash calls. Nothing here keeps a secret. Matching and ordering are the engine's
// (`lib/search.ts`); this file only shapes what a list shows.
import { COPY } from "../copy";
import { LIST } from "../copy/list";
import { engineCall } from "./engine";
import type { ItemSummary } from "./vault";


/** The secret that Quick Access copies: `password` if the item has one, otherwise the first one the engine will reveal. */
export function primarySecretField(item: ItemSummary): string | undefined {
  const shown = item.secret_fields.filter((name) => !item.hidden_fields.includes(name));
  return shown.includes("password") ? "password" : shown[0];
}

export const secretLabel = (field: string): string => (field === "password" ? COPY.vault.password : field.replace(/_/g, " "));

const KIND_NAMES: Readonly<Record<string, string | undefined>> = { ...COPY.nav, ...LIST.kinds };
/** The plural name of an item's kind. The engine also returns `password` and `record`, which the kind union does not list. */
export const kindLabel = (kind: string): string => KIND_NAMES[kind] ?? kind;

/** Host part of an origin for display; the origin itself when it does not parse. */
export function hostOf(origin: string): string {
  try { return new URL(origin).host; } catch { return origin; }
}

/** An item in the trash, as the engine lists it. `trashed_at` is Unix seconds. */
export interface TrashedItem {
  item: ItemSummary;
  trashed_at: number;
}

/**
 * Trash calls. The engine has no purge for one item: `vault.trash.purge` removes every trashed item whose retention
 * period has ended, and leaves the rest. Restoring returns the item's summary.
 */
export const trash = {
  list: async () => (await engineCall<{ items: TrashedItem[] }>("vault.trash.list")).items,
  restore: (id: string) => engineCall<ItemSummary>("vault.trash.restore", { id }),
  purgeExpired: () => engineCall<{ purged: number }>("vault.trash.purge"),
};
