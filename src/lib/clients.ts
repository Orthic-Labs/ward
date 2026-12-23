// The one door from the webview to the engine, and the typed clients bound to it. The Tauri side exposes a single
// `rk_shell_engine_call(method, params)` command; this module is the only place in the UI that names it, and it accepts only the
// commands listed here. There is no generic passthrough. The calls, their shapes and their rules are in
// @rightkit/vault-ui; views import its helpers and types directly. The words this app shows for them are bound here.
import { COPY } from "../copy";
import { DETAIL } from "../copy/detail";
import { LIST } from "../copy/list";
import {
  createAgentClient,
  createBackupClient,
  createBrowserClient,
  createDefaultsClient,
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
  runAction as runGuardedAction,
  type ViewGuard,
} from "@rightkit/vault-ui";
import { invoke } from "./host";
import { errorText } from "./session";

export type EngineCommand =
  | "doctor"
  | "browser.status"
  | "browser.install"
  | "browser.remove"
  | "vault.status"
  | "vault.create"
  | "vault.unlock"
  | "vault.unlock_device"
  | "vault.enroll_device"
  | "vault.unenroll_device"
  | "vault.lock"
  | "vault.change_password"
  | "vault.collections"
  | "vault.collection.add"
  | "vault.list"
  | "vault.get"
  | "vault.matches"
  | "vault.reveal"
  | "vault.totp"
  | "vault.capture.take"
  | "vault.save"
  | "vault.delete"
  | "vault.generate"
  | "vault.conflicts"
  | "vault.resolve"
  | "vault.import.preview"
  | "vault.import.commit"
  | "vault.export.sealed"
  | "vault.health.report"
  | "vault.health.breach_check"
  | "vault.sync.status"
  | "vault.sync.now"
  | "vault.sync.devices"
  | "vault.sync.pair_begin"
  | "vault.sync.pair_confirm"
  | "vault.sync.revoke"
  | "vault.sync.configure"
  | "vault.sync.set_token"
  | "vault.sync.join_begin"
  | "vault.sync.join_offer"
  | "vault.sync.join_confirm"
  | "vault.sync.join_countersign"
  | "vault.sync.join_finish"
  | "vault.recovery.kit"
  | "vault.recovery.status"
  | "vault.recovery.setup"
  | "vault.recovery.rotate"
  | "vault.backup.export"
  | "vault.backup.restore"
  | "vault.agent.approvals"
  | "vault.agent.decide"
  | "vault.agent.principals"
  | "vault.agent.pair"
  | "vault.agent.revoke"
  | "vault.agent.receipts"
  | "vault.workload.catalog"
  | "vault.workload.list"
  | "vault.workload.begin"
  | "vault.workload.reveal"
  | "vault.workload.issue"
  | "vault.workload.revoke"
  | "vault.workload.revocations"
  | "vault.agent.grants"
  | "vault.agent.halt"
  | "vault.agent.resume"
  | "vault.attachment.add"
  | "vault.attachment.remove"
  | "vault.attachment.save"
  | "vault.attachments"
  | "vault.backup.configure"
  | "vault.backup.drill"
  | "vault.backup.run"
  | "vault.backup.status"
  | "vault.defaults.get"
  | "vault.defaults.set"
  | "vault.edit"
  | "vault.events"
  | "vault.export.open"
  | "vault.generate.passphrase"
  | "vault.generate.username"
  | "vault.generated.clear"
  | "vault.generated.forget"
  | "vault.generated.keep"
  | "vault.generated.list"
  | "vault.generated.reveal"
  | "vault.health.dev_files"
  | "vault.hotp"
  | "vault.owner.decide"
  | "vault.owner.pending"
  | "vault.recovery_code.replace"
  | "vault.recovery_code.status"
  | "vault.recovery_code.take"
  | "vault.search"
  | "vault.templates"
  | "vault.trash"
  | "vault.trash.list"
  | "vault.trash.purge"
  | "vault.trash.restore"
  | "vault.travel.leave"
  | "vault.travel.return"
  | "vault.travel.status"
  | "vault.validate"
  | "vault.version.restore"
  | "vault.version.reveal"
  | "vault.versions"
  | "vault.versions.clear";

/** Internal to the typed clients. Nothing is logged here: inputs and results may hold secrets. */
const engineCall = createEngineCall<EngineCommand>((cmd, input) => invoke<unknown>("rk_shell_engine_call", { method: cmd, params: input }));

/** Engine health check behind the status footer. Returns the engine's reply as text. */
export async function engineDoctor(): Promise<string> {
  return JSON.stringify(await engineCall<unknown>("doctor"));
}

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

const REFUSAL_WORDS = {
  conflict: DETAIL.conflict,
  alreadyExists: DETAIL.attachments.alreadyExists,
  attachmentMissing: DETAIL.attachments.missing,
};

/** The words shown for a refusal. A secret or the request is never shown. */
const explain = (e: unknown): string => explainRefusal(e, REFUSAL_WORDS, errorText);

/** Runs one user action under the vault guard, with this app's refusal words. */
export const runAction = (guard: ViewGuard, work: () => Promise<string | undefined>, setNote: (message: string) => void): void =>
  runGuardedAction(guard, work, setNote, explain);

/** Plural names of the item kinds: the app's nav words, plus the names the engine returns that the kind list does not name. */
export const KIND_NAMES: Readonly<Record<string, string | undefined>> = { ...COPY.nav, ...LIST.kinds };
