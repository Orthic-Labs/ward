// Wording for the enrollment screens and the enrollment worker. Plain text, our own sentences only: the core's own messages
// are never shown. The package supplies the codes; the sentences for them are ours.
import { EnrollError, type EnrollCopy, type EnrollErrorCode } from "@rightkit/vault-web";

/** Wording the UI may show, one per error code. Never the core's own message: it is not ours to forward. */
export const ENROLL_MESSAGES: Readonly<Record<EnrollErrorCode, string>> = {
  pair_mismatch: "That code does not match. Check the code on the other device and try again.",
  pair_burned: "Too many wrong codes. Start pairing again.",
  pair_order: "That step is not available yet. Start pairing again.",
  roster_invalid: "The device list from the server did not verify, so nothing was accepted.",
  bundle_invalid: "The keys sent to this browser did not verify, so nothing was accepted.",
  rollback: "The server showed an older device list than this browser has already seen. Nothing was accepted.",
  unlock_failed: "The password or Secret Key is not right for this vault.",
  secret_key_needed: "Enter the Secret Key from your Emergency Kit.",
  kdf_out_of_range: "This vault asks for key derivation settings outside the supported range.",
  kdf_unsupported: "This browser cannot allocate the memory this vault needs to unlock. Use another browser or device.",
  recovery_invalid: "That recovery code is not valid. Check it against your Emergency Kit.",
  stale_prf: "Passkey unlock is out of date for this vault. Unlock with the password and Secret Key.",
  relay: "The sync service did not answer correctly. Try again.",
  expired: "This session expired. Start again.",
  revoked: "This browser was removed from the account. Its local copy has been erased.",
  unsupported: "This browser or authenticator does not support that.",
  cancelled: "Cancelled.",
  invalid: "That input is not valid.",
  memory: "The browser ran out of memory for the vault.",
  format: "The vault core wrote an unexpected format.",
  internal: "That did not work. Try again.",
};

const STORAGE_MESSAGE = "Browser storage is unavailable (private mode or blocked). RightPass cannot keep a vault here.";

/** The wording the enrollment worker and client are given. */
export const ENROLL_COPY: EnrollCopy = {
  codes: ENROLL_MESSAGES,
  storageUnavailable: STORAGE_MESSAGE,
  storageBlocked: STORAGE_MESSAGE,
  workerUnavailable: "The enrollment worker could not start in this browser.",
  hasVault: "This browser already holds a vault. Unlock it, or remove this browser first.",
  invitationInvalid: "That pairing invitation is not valid. Copy it again from the device you are pairing with.",
  noVault: "This browser holds no vault.",
};

export const isEnrollCode = (code: string): code is EnrollErrorCode => Object.hasOwn(ENROLL_MESSAGES, code);

/** Text for any error that reached the UI. Our own wording only. */
export function enrollMessage(error: unknown): string {
  // Thrown on this thread (the passkey ceremonies): its `message` is the bare code unless a sentence was given.
  if (error instanceof EnrollError) return error.text ?? ENROLL_MESSAGES[error.code];
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && isEnrollCode(code)) {
    const text = (error as Error).message;
    // Some worker errors carry a sentence written here for this exact case (an existing vault, a bad invitation).
    return text && text.length <= 200 ? text : ENROLL_MESSAGES[code];
  }
  if (code === "unavailable" || code === "blocked") return STORAGE_MESSAGE;
  return ENROLL_MESSAGES.internal;
}
