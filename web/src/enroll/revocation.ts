// Revocation for the web vault's screens. The rules are the package's (`createRevocation`). This file names the worker call
// they use. SyncPanel gives `reconcilePass` the roster each sync pass verified, locks on the core's `self_revoked`
// refusal and calls `serverSaysRevoked` when the server refused the sign-in.
import { createRevocation } from "@rightkit/vault-web";
import { enrollClient } from "./client";

export const revocation = createRevocation((entriesJson) => enrollClient.call("reconcile_roster", { entriesJson }));
