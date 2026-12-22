// Typed wrappers for the record-template and edit calls the item form makes. The engine decides every rule: which
// fields a record type has, which are secret, which may be generated, which plain fields only the engine writes, and
// whether an edit is valid. Nothing here keeps a secret or works out a rule.
import { engineCall } from "./engine";
import type { ItemKind, ItemMeta, ItemSummary } from "./vault";

/** How a field's value is written and shown (the engine's `FieldKind`, snake_case). */
export type TemplateFieldKind =
  | "text" | "secret" | "multiline" | "date" | "month" | "url" | "email" | "phone"
  | "otp" | "number" | "country" | "reference";

export interface TemplateField {
  name: string;
  kind: TemplateFieldKind;
  /** Secret fields go in the item's secrets, never in its plain fields. */
  secret: boolean;
  required: boolean;
  /** True only where a generated password makes sense for this secret. */
  generate: boolean;
}

export interface RecordTemplate {
  id: string;
  kind: ItemKind;
  fields: TemplateField[];
  /** Plain field names only the engine writes. The form never edits them and sends them back unchanged. */
  managed_fields: string[];
}

/** Every record type this engine knows, in the order an editor offers them. */
export const listTemplates = async (): Promise<RecordTemplate[]> =>
  (await engineCall<{ templates: RecordTemplate[] }>("vault.templates")).templates;

/**
 * Save an edit to an existing item. `expected_revision` makes the engine refuse a stale write. `set_secrets` holds only
 * values typed in this form; `remove_secrets` names stored secrets to drop. Stored secrets not named stay as they are,
 * so no stored secret is read or sent back. `meta` replaces the item's details as a whole, so send all of it.
 */
export interface ItemEditInput {
  collection: string;
  kind: ItemKind;
  title: string;
  username: string;
  origins: string[];
  fields: Record<string, string>;
  set_secrets: Record<string, string>;
  remove_secrets: string[];
  meta: ItemMeta;
}
export const editItem = (item: ItemSummary, edit: ItemEditInput) =>
  engineCall<ItemSummary>("vault.edit", { id: item.id, expected_revision: item.revision, ...edit });

/**
 * Check a record against its record type before it is saved: required fields are present and each value has its kind's
 * format. `stored` names the secrets the item already holds that this save keeps, so they count as present. The engine
 * decides; nothing is stored by this call.
 */
export interface ItemCheckInput {
  kind: ItemKind;
  meta: ItemMeta;
  fields: Record<string, string>;
  secrets: Record<string, string>;
  stored: string[];
}
export const checkItem = async (input: ItemCheckInput): Promise<true> => {
  await engineCall<unknown>("vault.validate", { ...input });
  return true;
};

/** Move an item to the trash. It can be restored until the trash is emptied. */
export const trashItem = (id: string) => engineCall<{ trashed: boolean }>("vault.trash", { id });
