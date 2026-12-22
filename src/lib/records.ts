// Typed calls for the item detail pane: secrets, one-time codes, earlier versions, files and recovery codes.
// Every call goes through engineCall in ./engine. Nothing here keeps a secret, logs, or works out a rule: the engine does that.
import { DETAIL } from "../copy/detail";
import { EngineError, engineCall, isLocked } from "./engine";
import { errorText, type useVaultGuard } from "./session";
import type { ItemSummary, TotpCode } from "./vault";

/** The secret names that get plain Reveal and Copy rows: every stored name the engine does not mark as hidden. */
export const shownSecrets = (secretFields: readonly string[], hiddenFields: readonly string[]): string[] =>
  secretFields.filter((field) => !hiddenFields.includes(field));

export interface VersionInfo {
  revision: string;
  replaced_at: number;
  title: string;
  username: string | null;
  origins: string[];
  fields: Record<string, string>;
  secret_fields: string[];
  /** The names in `secret_fields` that are not shown as plain rows. */
  hidden_fields: string[];
}

export interface AttachmentInfo {
  id: string;
  name: string;
  size: number;
  /** False on a device that has the item but not yet the sealed file. */
  stored: boolean;
}

export interface HotpCode {
  code: string;
  counter: number;
  revision: number;
}

export interface RecoveryStatus {
  total: number;
  left: number;
}

/** One secret field, on a deliberate user action. The caller owns the value: show it briefly, copy it, drop it. */
export const revealSecret = async (id: string, field: string): Promise<string> =>
  (await engineCall<{ value: string }>("vault.reveal", { id, field })).value;

/** Live RFC 6238 code. The seed never leaves the engine. */
export const totpCode = (id: string) => engineCall<TotpCode>("vault.totp", { id });

/** The next HOTP code. The engine moves the counter and saves the item, so the revision changes. */
export const hotpNext = (id: string, expectedRevision: number) => engineCall<HotpCode>("vault.hotp", { id, expected_revision: expectedRevision });

export const versions = async (id: string): Promise<VersionInfo[]> =>
  (await engineCall<{ versions: VersionInfo[] }>("vault.versions", { id })).versions;

export const versionReveal = async (id: string, revision: string, field: string): Promise<string> =>
  (await engineCall<{ value: string }>("vault.version.reveal", { id, revision, field })).value;

export const versionRestore = (id: string, revision: string) => engineCall<ItemSummary>("vault.version.restore", { id, revision });

export const versionsClear = (id: string) => engineCall<ItemSummary>("vault.versions.clear", { id });

export const attachments = async (id: string): Promise<AttachmentInfo[]> =>
  (await engineCall<{ attachments: AttachmentInfo[] }>("vault.attachments", { id })).attachments;

/** Seals the file at `path` (a full path) into the item. The engine refuses unless `expectedRevision` is the item's current revision. */
export const attachmentAdd = (id: string, expectedRevision: number, path: string) =>
  engineCall<{ item: ItemSummary; attachment: AttachmentInfo }>("vault.attachment.add", { id, expected_revision: expectedRevision, path });

/** Writes an attachment out to `path` (a full path). Without `replace` an existing file is refused with `already_exists`. */
export const attachmentSave = (id: string, attachment: string, path: string, replace: boolean) =>
  engineCall<{ saved: boolean }>("vault.attachment.save", { id, attachment, path, replace });

export const attachmentRemove = (id: string, expectedRevision: number, attachment: string) =>
  engineCall<ItemSummary>("vault.attachment.remove", { id, expected_revision: expectedRevision, attachment });

export const recoveryStatus = (id: string) => engineCall<RecoveryStatus>("vault.recovery_code.status", { id });

/** Takes the next unused recovery code. It is consumed by this call. */
export const recoveryTake = async (id: string, expectedRevision: number): Promise<string> =>
  (await engineCall<{ value: string }>("vault.recovery_code.take", { id, expected_revision: expectedRevision })).value;

/** Replaces the whole list. `codes` is the new list, one code per line. */
export const recoveryReplace = (id: string, expectedRevision: number, codes: string) =>
  engineCall<RecoveryStatus>("vault.recovery_code.replace", { id, expected_revision: expectedRevision, codes });

export type Guard = ReturnType<typeof useVaultGuard>;

/** The words shown for a refusal. The engine's code decides them; a secret or the request is never shown. */
export function explain(e: unknown): string {
  if (e instanceof EngineError) {
    if (e.code === "conflict") return DETAIL.conflict;
    if (e.code === "already_exists") return DETAIL.attachments.alreadyExists;
    if (e.code === "attachment_missing") return DETAIL.attachments.missing;
  }
  return errorText(e);
}

/**
 * Runs one user action under the vault guard. `work` returns the success words, or nothing. A refusal is shown as
 * plain words in `setNote`; a lock is passed on so the guard can lock the session.
 */
export function runAction(guard: Guard, work: () => Promise<string | undefined>, setNote: (message: string) => void): void {
  setNote("");
  void guard(async () => {
    try {
      const message = await work();
      if (message) setNote(message);
    } catch (e) {
      if (isLocked(e)) throw e;
      setNote(explain(e));
    }
  }, setNote);
}
