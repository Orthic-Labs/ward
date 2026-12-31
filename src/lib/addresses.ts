import { ADDRESS_LABELS } from "../copy/form";

/** The parts of a stored address, in the order they are typed. The core keeps each as `address.<id>.<part>`. */
export const ADDRESS_PARTS = ["line1", "line2", "city", "region", "postal_code", "country"] as const;
type Part = (typeof ADDRESS_PARTS)[number];

/** The id and part a field name stands for, if it is part of an address. */
export function addressPart(name: string): { id: string; part: Part } | undefined {
  const [prefix, id, part, more] = name.split(".");
  const known = ADDRESS_PARTS.find((p) => p === part);
  return prefix === "address" && id && known && more === undefined ? { id, part: known } : undefined;
}

export const addressField = (id: string, part: Part): string => `address.${id}.${part}`;

/** The addresses among these field names. A new item starts with one, as on the iPhone. */
export const addressIds = (names: readonly string[]): readonly string[] =>
  [...new Set(names.flatMap((name) => addressPart(name)?.id ?? []))].sort();

/** What an address is called: the first is only "Address". */
export const addressName = (id: string): string => (id === "home" ? ADDRESS_LABELS.home : id.replace(/^./, (c) => c.toUpperCase()).replace(/_/g, " "));
