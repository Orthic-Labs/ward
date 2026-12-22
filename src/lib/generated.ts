// Generator calls that are not passwords: passphrases and user names, and the list of values the owner chose to keep.
// The engine makes every value. A kept value is listed without its content; `reveal` answers one value on request.
import { engineCall } from "./engine";

export type GeneratedKind = "password" | "passphrase" | "username";

/** A kept value without its content. `length` is in characters. `at` is Unix seconds. */
export interface KeptValue {
  id: string;
  kind: GeneratedKind;
  at: number;
  length: number;
}

export interface PassphraseOptions {
  /** Words, 3 to 12. The engine uses 6 when omitted. */
  words?: number;
  /** Placed between words. At most 4 printable ASCII characters; may be empty. */
  separator?: string;
  capitalize?: boolean;
  /** Append one random digit after the last word. */
  number?: boolean;
}

export interface PassphraseResult {
  value: string;
  entropy_bits: number;
}

export type UsernameStyle = "words" | "random";

export const generators = {
  passphrase: (options: PassphraseOptions) => engineCall<PassphraseResult>("vault.generate.passphrase", { ...options }),
  username: async (style: UsernameStyle) => (await engineCall<{ value: string }>("vault.generate.username", { style })).value,
};

export const kept = {
  list: async () => (await engineCall<{ values: KeptValue[] }>("vault.generated.list")).values,
  /** Keeps a value the engine just made. The value is sent once and the engine keeps it. */
  keep: async (kind: GeneratedKind, value: string) => (await engineCall<{ id: string }>("vault.generated.keep", { kind, value })).id,
  /** One kept value, on a deliberate user action. The caller shows it briefly and drops it. */
  reveal: async (id: string) => (await engineCall<{ value: string }>("vault.generated.reveal", { id })).value,
  forget: (id: string) => engineCall<{ forgotten: boolean }>("vault.generated.forget", { id }),
  clear: () => engineCall<{ cleared: boolean }>("vault.generated.clear"),
};
