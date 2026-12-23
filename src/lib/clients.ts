// The one door from the webview to the engine, and the typed clients bound to it. It goes over the shell's engine call and
// accepts only `EngineCommand`: there is no generic passthrough. The calls, their shapes and their rules are in
// @rightkit/vault-ui; views import its helpers and types directly. The words this app shows for them are bound here.
import { COPY } from "../copy";
import { DETAIL } from "../copy/detail";
import { LIST } from "../copy/list";
import {
  createAgentClient,
  createBackupClient,
  createBrowserClient,
  createDefaultsClient,
  createDoctorClient,
  createEngineCall,
  createEventsClient,
  createGeneratorClient,
  createHealthClient,
  createKeptClient,
  createMigrationClient,
  createOwnerClient,
  createRecordClient,
  createRecoveryClient,
  createSearchClient,
  createSyncClient,
  createTemplateClient,
  createTrashClient,
  createTravelClient,
  createVaultClient,
  createWorkloadClient,
  explainRefusal,
  type EngineCommand,
} from "@rightkit/vault-ui";
import { errorText } from "./session";
import { shell } from "./shell";

/** Internal to the typed clients. Nothing is logged here: inputs and results may hold secrets. */
const engineCall = createEngineCall<EngineCommand>((cmd, input) => {
  if (!shell) throw new Error("the engine needs the Tauri shell; install a development build with `right-release dev`");
  return shell.engine.call(cmd, input);
});

/** Engine health check behind the status footer. */
export const doctorClient = createDoctorClient(engineCall);

export const vault = createVaultClient(engineCall);
export const agents = createAgentClient(engineCall);
export const sync = createSyncClient(engineCall);
export const workloads = createWorkloadClient(engineCall);
export const { listTemplates, editItem, checkItem, trashItem } = createTemplateClient(engineCall);
export const migration = createMigrationClient(engineCall);

/** The engine's name for a RightPass sealed export. It is read with a passphrase, never with a key file. */
export const SEALED_FORMAT = "rightpass_export";

export const records = createRecordClient(engineCall);
export const recovery = createRecoveryClient(engineCall);
export const backup = createBackupClient(engineCall);
export const generators = createGeneratorClient(engineCall);
export const kept = createKeptClient(engineCall);
export const health = createHealthClient(engineCall);
export const travel = createTravelClient(engineCall);
export const trash = createTrashClient(engineCall);
export const owner = createOwnerClient(engineCall);
export const browsers = createBrowserClient(engineCall);
export const events = createEventsClient(engineCall);
export const search = createSearchClient(engineCall);
export const defaults = createDefaultsClient(engineCall);

/** This app's words for the refusals an item detail can show. */
export const REFUSAL_WORDS = {
  conflict: DETAIL.conflict,
  alreadyExists: DETAIL.attachments.alreadyExists,
  attachmentMissing: DETAIL.attachments.missing,
};

/** The words shown for a refusal. A secret or the request is never shown. */
export const explain = (e: unknown): string => explainRefusal(e, REFUSAL_WORDS, errorText);

/** Plural names of the item kinds: the app's nav words, plus the names the engine returns that the kind list does not name. */
export const KIND_NAMES: Readonly<Record<string, string | undefined>> = { ...COPY.nav, ...LIST.kinds };
