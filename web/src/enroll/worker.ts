// The enroll worker (W3-07). It owns pairing and recovery sessions, the network calls for them, the roster check and the
// passkey (PRF) record. Keys stay in wasm memory (wasm-enroll.ts). Termination of this worker discards every session.
//
// Safety rules enforced here and again in the core:
//  - Order. Pairing is a state machine; a message for the wrong step fails the session, it is never "made to fit".
//    Nothing from the approver is acted on before the typed short code matched, except that an early `draft` is held.
//  - Trust anchor. The root device the roster must start from is the one the CONFIRMED offer named. Never the server's.
//  - Revocation is believed only from the signed roster. A server saying "revoked" causes a re-read, never a wipe.
//  - A vault is never overwritten: joining refuses when this browser already holds a header.
import { CiphertextStore as PackageStore, openIndexedDb } from "@rightkit/vault-web";
import type { PersistedVault } from "../crypto/types";
import type { EnrollCommandMap, EnrollCommandName, EnrollReply, EnrollRequest, EnrollStatus, PrfCreateOptions } from "./protocol";
import { EnrollStoreError, finishRevocationWipe, withEnrollStore } from "./store";
import { fetchPair, postPair, recoveryBundle, recoveryChallenge, recoveryEnroll, recoveryProofMessage, recoverySession, type RecoverySession } from "./transport";
import { LIMITS, b64url, hex, isHexAny, isName, parseInvitation, unhex, type DeviceRecord, type Invitation, type PairStep, type PrfRecord, type RosterPin } from "./types";
import {
  EnrollError, coded, deriveRecoveryProof, openCanary, openCoreForPrf, prfContextOf, sealCanary, sealVaultForPrf, startPairing, trialOpenWithPrf, verifyRoster,
  type PairingHandle, type VaultCore, ENROLL_MESSAGES,
} from "./wasm-enroll";

interface WorkerScope {
  postMessage(message: unknown): void;
  addEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
}
const scope = self as unknown as WorkerScope;
const nowSeconds = () => Math.floor(Date.now() / 1000);

// ---------------------------------------------------------------------------------------------------------------
// Session state. All of it is memory only and dies with the worker.
// ---------------------------------------------------------------------------------------------------------------

interface PairState {
  step: PairStep;
  inv?: Invitation;
  handle?: PairingHandle;
  deadline: number;
  lastN: number;
  code?: string;
  deviceId?: string;
  error?: string;
}
const pair: PairState = { step: "idle", deadline: 0, lastN: 0 };

interface RecoverState {
  step: "idle" | "signed_in";
  account?: string;
  session?: RecoverySession;
}
const recover: RecoverState = { step: "idle" };

interface PrfState {
  stage: "idle" | "begun" | "registered";
  core?: VaultCore;
  persisted?: PersistedVault;
  account?: string;
  deviceId?: string;
  deviceKeys?: DeviceRecord["keys"];
  prfSalt?: string;
  kdfSalt?: string;
  credentialId?: string;
  envelope?: PrfRecord["envelope"];
  canary?: PrfRecord["envelope"];
  deadline: number;
  timer?: ReturnType<typeof setTimeout>;
}
const prf: PrfState = { stage: "idle", deadline: 0 };

function resetPair(step: PairStep = "idle", error?: string): void {
  pair.handle?.dispose();
  delete pair.handle;
  delete pair.inv;
  delete pair.code;
  delete pair.deviceId;
  pair.step = step;
  pair.lastN = 0;
  pair.deadline = 0;
  if (error !== undefined) pair.error = error; else delete pair.error;
}

function resetRecover(): void {
  delete recover.session;
  delete recover.account;
  recover.step = "idle";
}

function resetPrf(): void {
  if (prf.timer !== undefined) clearTimeout(prf.timer);
  try { prf.core?.free(); } catch { /* freed */ }
  delete prf.core; delete prf.persisted; delete prf.account; delete prf.deviceId; delete prf.deviceKeys; delete prf.prfSalt;
  delete prf.kdfSalt; delete prf.credentialId; delete prf.envelope; delete prf.canary; delete prf.timer;
  prf.stage = "idle";
  prf.deadline = 0;
}

// Commands run one at a time. A poll and a confirm may not interleave inside a session.
let chain: Promise<unknown> = Promise.resolve();
const serial = <T>(work: () => Promise<T>): Promise<T> => {
  const next = chain.then(work, work);
  chain = next.catch(() => undefined);
  return next;
};

// The vault package's store, opened once per worker and reused by every command. A worker is terminated when its flow
// ends, so this handle never outlives the screen that opened it. A failed open is not kept, so the next call retries.
let vaultStore: Promise<PackageStore> | undefined;
function packageStore(): Promise<PackageStore> {
  vaultStore ??= openIndexedDb(indexedDB).then(
    (backend) => new PackageStore(backend),
    (error: unknown) => { vaultStore = undefined; throw error; },
  );
  return vaultStore;
}

/** Whether this browser holds a vault header, read from the vault package's own store (the database it creates and upgrades). */
async function holdsVault(): Promise<boolean> {
  const vault = await packageStore();
  return (await vault.readMeta()) !== undefined;
}

/** Whether a recovery was begun on this browser and not yet ended by `recovery.saved`. */
async function recoveryPending(): Promise<{ pending: boolean }> {
  const vault = await packageStore();
  return { pending: (await vault.readSync()).recoveryRecord !== undefined };
}

async function status(): Promise<EnrollStatus> {
  // An interrupted revocation wipe is completed before anything is reported.
  const marker = await withEnrollStore(async (s) => (await s.readRevoked()) !== undefined);
  if (marker) await finishRevocationWipe(await packageStore());
  const [device, record] = await withEnrollStore(async (s) => [await s.readDevice(), await s.readPrf()] as const);
  // A revoked browser reports so without reading the vault store, so a failure to read it can never hide the marker.
  const hasVault = marker ? false : await holdsVault();
  return {
    revoked: marker,
    hasVault,
    enrolled: device !== undefined,
    pair: { step: pair.step, ...(pair.code ? { code: pair.code } : {}), ...(pair.deviceId ? { deviceId: pair.deviceId } : {}), ...(pair.error ? { error: pair.error } : {}) },
    recover: { step: recover.step },
    prf: record ? { present: true, credentialId: record.credentialId, prfSalt: record.prfSalt } : { present: false },
  };
}

async function requireNoVault(): Promise<void> {
  if (await withEnrollStore((s) => s.readRevoked()).then((m) => m !== undefined)) throw new EnrollError("revoked");
  if (await holdsVault()) throw new EnrollError("invalid", "This browser already holds a vault. Unlock it, or remove this browser first.");
}

/** Write the joined vault: device record first, then the vault header. A failure leaves neither. */
async function persistJoin(account: string, joined: { meta: PersistedVault["meta"]; deviceKeys: DeviceRecord["keys"]; pin: RosterPin }): Promise<void> {
  if (joined.meta.vaultId !== account) throw new EnrollError("bundle_invalid");
  const record: DeviceRecord = { account, deviceId: joined.meta.deviceId, keys: joined.deviceKeys, pin: joined.pin, enrolledAt: nowSeconds() };
  await withEnrollStore(async (s) => {
    await s.eraseDeviceMaterial(); // nothing of an earlier vault may be inherited
    await s.putDevice(record);
  });
  const vault = await packageStore();
  try {
    if ((await vault.readMeta()) !== undefined) throw new EnrollError("invalid");
    await vault.apply({ meta: joined.meta, putCollections: [], putRevisions: [], deleteRevisionIds: [], enqueue: [], dequeue: [] });
  } catch (error) {
    await withEnrollStore((s) => s.eraseDeviceMaterial());
    throw error;
  }
  await withEnrollStore((s) => s.clearRevoked());
}

// ---------------------------------------------------------------------------------------------------------------
// Pairing
// ---------------------------------------------------------------------------------------------------------------

interface BundleBody { readonly roster: unknown[]; readonly sealed: string }

function parseBundleBody(body: string): BundleBody {
  let v: unknown;
  try { v = JSON.parse(body); } catch { throw new EnrollError("bundle_invalid"); }
  const r = v as Partial<BundleBody> | null;
  if (typeof r !== "object" || r === null || !Array.isArray(r.roster) || r.roster.length === 0 || r.roster.length > LIMITS.rosterEntries ||
      typeof r.sealed !== "string" || r.sealed.length > LIMITS.relayBodyChars || !isHexAny(r.sealed, LIMITS.relayBodyChars)) throw new EnrollError("bundle_invalid");
  return { roster: r.roster, sealed: r.sealed };
}

function failPair(error: unknown): never {
  const e = error instanceof EnrollError ? error : new EnrollError("internal");
  resetPair("failed", e.code);
  throw e;
}

async function pairStart({ invitation }: { invitation: string }): Promise<EnrollStatus> {
  if (pair.step !== "idle" && pair.step !== "failed") resetPair();
  const inv = parseInvitation(invitation);
  if (!inv) throw new EnrollError("invalid", "That pairing invitation is not valid. Copy it again from the device you are pairing with.");
  await requireNoVault();
  resetPair();
  try {
    const handle = await startPairing(inv.account);
    pair.handle = handle;
    pair.inv = inv;
    pair.deviceId = handle.deviceId();
    pair.deadline = Date.now() + LIMITS.pairTtlMs;
    await postPair(inv, "request", handle.requestJson);
    pair.step = "waiting_offer";
  } catch (error) {
    failPair(error);
  }
  return status();
}

async function pairPoll(): Promise<EnrollStatus> {
  const { handle, inv } = pair;
  if (!handle || !inv || pair.step === "idle" || pair.step === "failed" || pair.step === "ready" || pair.step === "joined") return status();
  if (Date.now() > pair.deadline) failPair(new EnrollError("expired"));
  // A read that fails or comes back malformed changes nothing and is retried at the next poll. A relay can always stall
  // a session; it cannot make this side accept anything. Only expiry ends it.
  let page: Awaited<ReturnType<typeof fetchPair>>;
  try {
    page = await fetchPair(inv, pair.lastN);
  } catch (error) {
    if (error instanceof EnrollError && error.code === "expired") failPair(error);
    return status();
  }
  try {
    let previous = pair.lastN;
    for (const m of page.messages) {
      if (m.n <= previous) throw new EnrollError("relay"); // out of order or replayed
      if (m.kind === "draft" && pair.step === "compare") break; // hold it until this side's code is typed
      previous = m.n;
      pair.lastN = m.n;
      if (m.kind === "offer" && pair.step === "waiting_offer") {
        const { revealJson, code } = handle.receiveOffer(m.body);
        await postPair(inv, "reveal", revealJson);
        pair.code = code;
        pair.step = "compare";
      } else if (m.kind === "draft" && pair.step === "waiting_draft") {
        const signature = handle.countersign(m.body);
        await postPair(inv, "countersignature", hex(signature));
        pair.step = "waiting_bundle";
      } else if (m.kind === "bundle" && pair.step === "waiting_bundle") {
        const body = parseBundleBody(m.body);
        handle.acceptEnrollment(JSON.stringify(body.roster), unhex(body.sealed), inv.slot);
        pair.step = "ready";
        delete pair.code;
        break;
      } else {
        throw new EnrollError("pair_order");
      }
    }
  } catch (error) {
    failPair(error);
  }
  return status();
}

async function pairConfirm({ typed }: { typed: string }): Promise<EnrollStatus> {
  if (pair.step !== "compare" || !pair.handle) throw new EnrollError("pair_order");
  if (typed.length > 32) throw new EnrollError("invalid");
  try {
    pair.handle.confirmCode(typed);
    pair.step = "waiting_draft";
  } catch (error) {
    if (error instanceof EnrollError && error.code === "pair_mismatch") throw error; // the core counts the tries
    failPair(error); // burned, or anything else: the session is over
  }
  return status();
}

async function pairFinish({ password, secretKey }: { password: string; secretKey: string }): Promise<{ account: string }> {
  const { handle, inv } = pair;
  if (pair.step !== "ready" || !handle || !inv) throw new EnrollError("pair_order");
  if (password.length === 0 || password.length > 1024) throw new EnrollError("invalid");
  if (secretKey.trim() === "") throw new EnrollError("secret_key_needed");
  // The core checks the header's root key against the root key the approver sealed. A wrong password is not a failure of
  // the session: the person may try again, the keys stay inside the session.
  const joined = handle.finishJoin(password, secretKey.trim());
  await requireNoVault();
  await persistJoin(inv.account, joined);
  resetPair("joined");
  return { account: inv.account };
}

// ---------------------------------------------------------------------------------------------------------------
// Recovery
// ---------------------------------------------------------------------------------------------------------------

async function recoverCode({ account, code }: { account: string; code: string }): Promise<EnrollStatus> {
  if (!isName(account) || code.length === 0 || code.length > 128) throw new EnrollError("invalid");
  await requireNoVault();
  resetRecover();
  // The code goes into the core as a derivation input only. What leaves is a lookup id and a signature over a
  // server challenge bound to account, audience and expiry. The code itself is never an argument to the network layer.
  const proof = await deriveRecoveryProof(code.trim(), account);
  try {
    const lookup = proof.lookupId();
    const challenge = await recoveryChallenge(account, lookup);
    const signature = proof.sign(recoveryProofMessage(account, lookup, challenge));
    recover.session = await recoverySession(account, lookup, challenge, hex(signature));
  } finally {
    proof.dispose();
  }
  recover.account = account;
  recover.step = "signed_in";
  return status();
}

// Recovery on the vault package (ABI 3): this worker keeps the sign-in token and does the two network calls; the vault
// worker does the cryptography and the local write in `recovery.prepare`, `recovery.finish` and `recovery.saved`.
async function recoverBundle(): Promise<{ bundle: string }> {
  if (recover.step !== "signed_in" || !recover.session) throw new EnrollError("pair_order");
  return { bundle: await recoveryBundle(recover.session.token) };
}

async function recoverSend({ entryJson, statementJson, newVerifier }: { entryJson: string; statementJson: string; newVerifier: string }): Promise<{ sent: true }> {
  if (recover.step !== "signed_in" || !recover.session) throw new EnrollError("pair_order");
  if (entryJson.length === 0 || statementJson.length === 0 || newVerifier.length === 0) throw new EnrollError("invalid");
  await recoveryEnroll(recover.session.token, entryJson, statementJson, newVerifier);
  resetRecover();
  return { sent: true };
}

// ---------------------------------------------------------------------------------------------------------------
// Roster, lock and revoke
// ---------------------------------------------------------------------------------------------------------------

async function reconcileRoster({ entriesJson }: { entriesJson: string }): Promise<EnrollCommandMap["reconcile_roster"]["result"]> {
  if (entriesJson.length > LIMITS.relayBodyChars * 4) throw new EnrollError("invalid");
  const device = await withEnrollStore((s) => s.readDevice());
  if (!device) return { state: "not_enrolled" };
  const verdict = await verifyRoster(device.pin, entriesJson, device.deviceId);
  if (verdict.state === "revoked") {
    // Marker first and alone, then the erase, so a crash anywhere still ends in a browser that will not unlock.
    await withEnrollStore((s) => s.markRevoked({ at: nowSeconds(), rosterSeq: verdict.rosterSeq, rosterHash: verdict.rosterHash, account: device.account, deviceId: device.deviceId }));
    resetPair(); resetRecover(); resetPrf();
    await finishRevocationWipe(await packageStore());
    return { state: "revoked", rosterSeq: verdict.rosterSeq };
  }
  if (verdict.state === "absent") {
    // A device that enrolled is in the signed roster. If the server's roster lacks it, the roster is not to be believed.
    // Nothing is wiped on that: a hostile server must not be able to erase a vault by omission.
    throw new EnrollError("roster_invalid");
  }
  const pin: RosterPin = { rootDevice: device.pin.rootDevice, rosterSeq: verdict.rosterSeq, rosterHash: verdict.rosterHash, generation: verdict.generation };
  await withEnrollStore((s) => s.putDevice({ ...device, pin }));
  return { state: "active", rosterSeq: verdict.rosterSeq };
}

async function ackRevoked(): Promise<EnrollStatus> {
  await finishRevocationWipe(await packageStore());
  await withEnrollStore((s) => s.clearRevoked());
  return status();
}

// ---------------------------------------------------------------------------------------------------------------
// Passkey (PRF) remembered browser
// ---------------------------------------------------------------------------------------------------------------

const randomBytes = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));

function prfAlive(stage: PrfState["stage"]): void {
  if (prf.stage !== stage || !prf.core || Date.now() > prf.deadline) {
    resetPrf();
    throw new EnrollError("expired");
  }
}

async function prfBegin({ password, secretKey }: { password: string; secretKey: string }): Promise<PrfCreateOptions> {
  resetPrf();
  if (password.length === 0 || password.length > 1024) throw new EnrollError("invalid");
  const persisted: PersistedVault | undefined = await (await packageStore()).readVault();
  if (!persisted) throw new EnrollError("invalid", "This browser holds no vault.");
  const device = await withEnrollStore((s) => s.readDevice());
  // Validation gate: a core is opened with the password AND the Secret Key, here, now. A PRF record can be built from no
  // other starting point, and the core refuses `sealForPrf` on a core that was not opened this way.
  const core = await openCoreForPrf(persisted, password, secretKey);
  prf.core = core;
  prf.persisted = persisted;
  prf.account = persisted.meta.vaultId;
  prf.deviceId = persisted.meta.deviceId;
  if (device) {
    if (device.account !== persisted.meta.vaultId || device.deviceId !== persisted.meta.deviceId) { resetPrf(); throw new EnrollError("invalid"); }
    prf.deviceKeys = device.keys;
  }
  prf.prfSalt = hex(randomBytes(32));
  prf.kdfSalt = hex(randomBytes(32));
  prf.deadline = Date.now() + LIMITS.prfWindowMs;
  prf.timer = setTimeout(resetPrf, LIMITS.prfWindowMs);
  prf.stage = "begun";
  return {
    rpName: "RightPass",
    userId: b64url(randomBytes(16)),
    userName: `RightPass ${persisted.meta.deviceId.slice(0, 12)}`,
    challenge: b64url(randomBytes(32)),
    prfSalt: prf.prfSalt,
  };
}

async function prfRegister({ credentialId, output }: { credentialId: string; output: Uint8Array }): Promise<{ verifyChallenge: string }> {
  try {
    prfAlive("begun");
    if (!/^[A-Za-z0-9_-]{1,1024}$/.test(credentialId) || !(output instanceof Uint8Array)) throw new EnrollError("invalid");
    const { core, account, deviceId, kdfSalt } = prf;
    if (!core || !account || !deviceId || !kdfSalt) throw new EnrollError("expired");
    // Each use of the output gets its own copy; every copy is zeroed by the call that consumed it.
    const vaultCtx = prfContextOf(account, deviceId, credentialId, "vault");
    const canaryCtx = prfContextOf(account, deviceId, credentialId, "canary");
    prf.envelope = sealVaultForPrf(core, output.slice(), vaultCtx, kdfSalt, prf.deviceKeys);
    prf.canary = sealCanary(output.slice(), canaryCtx, kdfSalt);
    prf.credentialId = credentialId;
    prf.stage = "registered";
    return { verifyChallenge: b64url(randomBytes(32)) };
  } catch (error) {
    resetPrf();
    return coded(error);
  } finally {
    output.fill(0);
  }
}

async function prfVerify({ output }: { output: Uint8Array }): Promise<{ enabled: true }> {
  try {
    prfAlive("registered");
    const { account, deviceId, kdfSalt, prfSalt, credentialId, envelope, canary, persisted } = prf;
    if (!account || !deviceId || !kdfSalt || !prfSalt || !credentialId || !envelope || !canary || !persisted || !(output instanceof Uint8Array)) throw new EnrollError("expired");
    // A second, fresh ceremony must reproduce the same PRF output. Two proofs before anything is stored:
    //  1. the canary sealed under the first output opens under this one;
    //  2. the real envelope opens the stored vault under this one.
    const canaryOk = openCanary(output.slice(), prfContextOf(account, deviceId, credentialId, "canary"), kdfSalt, canary);
    if (!canaryOk) throw new EnrollError("unsupported");
    const vaultOk = await trialOpenWithPrf(persisted, output.slice(), prfContextOf(account, deviceId, credentialId, "vault"), kdfSalt, envelope);
    if (!vaultOk) throw new EnrollError("unsupported");
    const record: PrfRecord = { version: 1, account, deviceId, credentialId, prfSalt, kdfSalt, envelope, createdAt: nowSeconds() };
    await withEnrollStore((s) => s.putPrf(record));
    resetPrf();
    return { enabled: true };
  } catch (error) {
    resetPrf(); // nothing is stored on any failure; the record exists only after both proofs
    return coded(error);
  } finally {
    output.fill(0);
  }
}

async function prfRemove(): Promise<EnrollStatus> {
  resetPrf();
  await withEnrollStore((s) => s.deletePrf());
  return status();
}

// ---------------------------------------------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------------------------------------------

type Handlers = { [C in EnrollCommandName]: (params: EnrollCommandMap[C]["params"]) => Promise<EnrollCommandMap[C]["result"]> };

const handlers: Handlers = {
  status,
  pair_start: pairStart,
  pair_poll: pairPoll,
  pair_confirm: pairConfirm,
  pair_finish: pairFinish,
  pair_cancel: async () => { resetPair(); return status(); },
  recover_code: recoverCode,
  recover_cancel: async () => { resetRecover(); return status(); },
  recover_bundle: recoverBundle,
  recover_send: recoverSend,
  recovery_pending: recoveryPending,
  reconcile_roster: reconcileRoster,
  ack_revoked: ackRevoked,
  prf_begin: prfBegin,
  prf_register: prfRegister,
  prf_verify: prfVerify,
  prf_abort: async () => { resetPrf(); return status(); },
  prf_remove: prfRemove,
};

function describe(error: unknown): { code: string; message: string } {
  if (error instanceof EnrollError) return { code: error.code, message: error.message };
  if (error instanceof EnrollStoreError) return { code: error.code === "blocked" ? "blocked" : "unavailable", message: error.message };
  return { code: "internal", message: ENROLL_MESSAGES.internal };
}

scope.addEventListener("message", (event) => {
  const request = event.data as EnrollRequest;
  if (typeof request !== "object" || request === null || typeof request.seq !== "number" || !Object.hasOwn(handlers, request.command)) return;
  const run = handlers[request.command] as (params: unknown) => Promise<unknown>;
  void serial(() => run(request.params ?? {})).then(
    (result) => scope.postMessage({ seq: request.seq, ok: true, result } satisfies EnrollReply),
    (error: unknown) => scope.postMessage({ seq: request.seq, ok: false, ...describe(error) } satisfies EnrollReply),
  );
});

scope.postMessage({ enrollReady: true });
