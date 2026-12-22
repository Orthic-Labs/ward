// The names this app keeps in the browser and the sentence it shows for the database. Each value is read by stored data or
// by other open tabs, so changing one strands what is already stored under it. The package takes them as parameters.
/** The IndexedDB database the vault's ciphertext lives in. */
export const DB_NAME = "rightpass-ciphertext";

/** The cross-tab channel that tells every open tab to lock. */
export const LOCK_CHANNEL = "rightpass-lock";

/** Shown when another tab holds an older version of the database open. */
export const DB_BLOCKED_MESSAGE = "Close the other RightPass tabs and try again.";
