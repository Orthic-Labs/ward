import test from "node:test";
import assert from "node:assert/strict";
import {
  acknowledgeKitAndProceed,
  continueWithoutSync,
  initialSetupFlowState,
  provisionExistingVault,
  startProvisionRetry,
  submitEnrollment,
} from "../src/onboarding/setup-flow-logic.ts";
import { eraseLocalEmptyVault, inspectLocalEmptyVault } from "../src/lib/local-vault-reset.ts";

const CLAIM = {
  ownerRootSignKey: "a".repeat(64),
  entryJson: '{"seq":1}',
};

/** Minimal in-memory IDBFactory fake for deterministic unit testing of empty-vault inspection & erase. */
function makeFakeIdb(initial = {}) {
  const dbs = new Map();
  for (const [dbName, stores] of Object.entries(initial)) {
    const storeMap = new Map();
    for (const [storeName, entries] of Object.entries(stores)) {
      storeMap.set(storeName, new Map(Object.entries(entries)));
    }
    dbs.set(dbName, storeMap);
  }

  function makeReq(executor) {
    const req = { result: undefined, error: null, onsuccess: null, onerror: null, onblocked: null, onupgradeneeded: null, transaction: null };
    queueMicrotask(() => executor(req));
    return req;
  }

  return {
    _dbs: dbs,
    open(name) {
      return makeReq((req) => {
        if (!dbs.has(name)) {
          let aborted = false;
          req.transaction = { abort() { aborted = true; } };
          req.onupgradeneeded?.({ oldVersion: 0 });
          if (aborted) {
            req.error = new Error("AbortError");
            req.onerror?.();
            return;
          }
          dbs.set(name, new Map());
        }
        const storeMap = dbs.get(name);
        req.result = {
          objectStoreNames: { contains: (s) => storeMap.has(s) },
          close() {},
          transaction() {
            return {
              objectStore(storeName) {
                const map = storeMap.get(storeName) ?? new Map();
                return {
                  get(key) { return makeReq((r) => { r.result = map.get(key); r.onsuccess?.(); }); },
                  count() { return makeReq((r) => { r.result = map.size; r.onsuccess?.(); }); },
                };
              },
            };
          },
        };
        req.onsuccess?.();
      });
    },
    deleteDatabase(name) {
      return makeReq((req) => {
        dbs.delete(name);
        req.onsuccess?.();
      });
    },
  };
}

test("Secret Key is shown immediately after enroll and provisioning does NOT start until user confirms 'I have saved it'", async () => {
  let enrollCalls = 0;
  let prepareCalls = 0;
  let provisionCalls = 0;
  const phases = [];
  const start = { ...initialSetupFlowState(true, false), phase: "password", skippedCloudflare: false };

  const deps = {
    enroll: async () => {
      enrollCalls++;
      return { account: "acct-1", kit: "RK-SECRET-KEY-1" };
    },
    prepareOwnerClaim: async () => {
      prepareCalls++;
      return CLAIM;
    },
    provisionAndClaim: async () => {
      provisionCalls++;
      return "https://ward-sync.user.workers.dev";
    },
    resetCloudflare: () => {},
    isCloudflareConnected: () => true,
    isTokenPath: () => true,
    formatError: (e) => (e instanceof Error ? e.message : String(e)),
  };

  // Step 1: enroll lands directly on `kit` with Secret Key; provisioning has NOT started.
  const afterEnroll = await submitEnrollment(start, "correct-horse-battery-staple", deps, (s) => phases.push(s.phase));
  assert.equal(enrollCalls, 1);
  assert.equal(prepareCalls, 0);
  assert.equal(provisionCalls, 0);
  assert.deepEqual(phases, ["kit"]);
  assert.equal(afterEnroll.phase, "kit");
  assert.equal(afterEnroll.enrolled, true);
  assert.deepEqual(afterEnroll.kit, { account: "acct-1", secretKey: "RK-SECRET-KEY-1" });

  // Step 2: user clicks "I have saved it" -> drops Secret Key, provisions, and shows sign-in address on `sync_done`.
  const afterConfirm = await acknowledgeKitAndProceed(afterEnroll, deps, (s) => phases.push(s.phase));
  assert.equal(enrollCalls, 1);
  assert.equal(prepareCalls, 1);
  assert.equal(provisionCalls, 1);
  assert.deepEqual(phases, ["kit", "provisioning", "sync_done"]);
  assert.equal(afterConfirm.phase, "sync_done");
  assert.equal(afterConfirm.kit, null);
  assert.equal(afterConfirm.signInAddress, "https://ward-sync.user.workers.dev");
  assert.equal(afterConfirm.usedTokenPath, true);
});

test("after user confirms Secret Key, provisionAndClaim failure goes to provision_failed (never password) and retries without re-enrolling", async () => {
  let enrollCalls = 0;
  let resetCalls = 0;
  const start = { ...initialSetupFlowState(true, false), phase: "password", skippedCloudflare: false };

  const afterEnroll = await submitEnrollment(start, "correct-horse-battery-staple", {
    enroll: async () => {
      enrollCalls++;
      return { account: "acct-1", kit: "RK-SECRET-KEY-1" };
    },
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => { throw new Error("must not run before kit confirmation"); },
    resetCloudflare: () => {},
    isCloudflareConnected: () => true,
    isTokenPath: () => false,
    formatError: (e) => (e instanceof Error ? e.message : String(e)),
  });
  assert.equal(afterEnroll.phase, "kit");

  const afterFail = await acknowledgeKitAndProceed(afterEnroll, {
    enroll: async () => { throw new Error("enroll must not run again"); },
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => { throw new Error("Cloudflare D1 error (HTTP 500)"); },
    resetCloudflare: () => { resetCalls++; },
    isCloudflareConnected: () => true,
    isTokenPath: () => false,
    formatError: (e) => (e instanceof Error ? e.message : String(e)),
  });
  assert.equal(afterFail.phase, "provision_failed");
  assert.equal(afterFail.kit, null);
  assert.match(afterFail.error, /Cloudflare D1 error/);

  // Retry path: reconnects Cloudflare without calling enroll, lands on sync_done with signInAddress.
  const reconnecting = startProvisionRetry(afterFail, () => { resetCalls++; });
  assert.equal(reconnecting.phase, "reconnect_cloudflare");
  assert.equal(reconnecting.enrolled, true);
  assert.equal(resetCalls, 1);

  const afterRetry = await provisionExistingVault(reconnecting, {
    enroll: async () => {
      enrollCalls++;
      throw new Error("enroll must never be called on retry");
    },
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => "https://ward-sync.retry.workers.dev",
    resetCloudflare: () => {},
    isCloudflareConnected: () => true,
    isTokenPath: () => false,
    formatError: (e) => (e instanceof Error ? e.message : String(e)),
  });
  assert.equal(enrollCalls, 1);
  assert.equal(afterRetry.phase, "sync_done");
  assert.equal(afterRetry.signInAddress, "https://ward-sync.retry.workers.dev");

  // Continue-without-sync path: resets Cloudflare and exits cleanly.
  const withoutSync = continueWithoutSync(afterFail, () => { resetCalls++; });
  assert.equal(withoutSync.phase, "done_local");
  assert.equal(withoutSync.skippedCloudflare, true);
});

test("reloading mid-provisioning: user already saved Secret Key to unlock & finish, OR can erase empty local vault to start over", async () => {
  // Simulated browser storage persisted by `enroll` before provisioning starts.
  const idb = makeFakeIdb({});
  const persistedVault = {
    meta: { vault: { vaultId: "acct-reload", deviceId: "dev_1" } },
    collections: { col_1: { id: "col_1" } },
    revisions: {},
    pending: {},
    sync: {},
  };

  let unlockedWithKey = null;
  let provisionStartedResolve;
  const provisionStarted = new Promise((r) => { provisionStartedResolve = r; });

  // 1. User enrolls, sees Secret Key BEFORE provisioning starts, and writes it down.
  const start = { ...initialSetupFlowState(true, false), phase: "password", skippedCloudflare: false };
  const kitState = await submitEnrollment(start, "pw-1234", {
    enroll: async () => {
      idb._dbs.set("ward-ciphertext", new Map(Object.entries(persistedVault).map(([k, v]) => [k, new Map(Object.entries(v))])));
      return { account: "acct-reload", kit: "RK-SAVED-BEFORE-PROVISION" };
    },
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => "https://ward-sync.example.workers.dev",
    resetCloudflare: () => {},
    isCloudflareConnected: () => true,
    isTokenPath: () => false,
    formatError: String,
  });
  assert.equal(kitState.phase, "kit");
  const savedSecretKey = kitState.kit.secretKey;
  assert.equal(savedSecretKey, "RK-SAVED-BEFORE-PROVISION");

  // 2. User confirms "I have saved it", provisioning starts, and tab reloads mid-provisioning (never resolves).
  const inFlight = acknowledgeKitAndProceed(kitState, {
    enroll: async () => { throw new Error("unexpected"); },
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => {
      provisionStartedResolve();
      return new Promise(() => {}); // tab reloads while this fetch is in flight
    },
    resetCloudflare: () => {},
    isCloudflareConnected: () => true,
    isTokenPath: () => false,
    formatError: String,
  });
  void inFlight;
  await provisionStarted;

  // 3. Simulated full reload on `/setup`: vault is now locked in IndexedDB with no Secret Key on device.
  const inspection = await inspectLocalEmptyVault(idb);
  assert.deepEqual(inspection, { hasVault: true, canStartOver: true });

  // 3a. Recovery Path A: user has the Secret Key they already saved before provisioning started.
  const reloadedFlow = initialSetupFlowState(true, true);
  assert.equal(reloadedFlow.phase, "cloudflare");
  // Simulate unlocking with master password + savedSecretKey, then finishing provisioning.
  unlockedWithKey = savedSecretKey;
  assert.equal(unlockedWithKey, "RK-SAVED-BEFORE-PROVISION");
  const resumed = await provisionExistingVault(reloadedFlow, {
    enroll: async () => { throw new Error("must not re-enroll after reload"); },
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => "https://ward-sync.resumed.workers.dev",
    resetCloudflare: () => {},
    isCloudflareConnected: () => true,
    isTokenPath: () => false,
    formatError: String,
  });
  assert.equal(resumed.phase, "sync_done");
  assert.equal(resumed.signInAddress, "https://ward-sync.resumed.workers.dev");

  // 3b. Recovery Path B: user chooses "Start over" on `/setup` or Unlock -> stops workers and erases empty local vault.
  let workersStopped = 0;
  const erased = await eraseLocalEmptyVault(() => { workersStopped++; }, idb);
  assert.equal(erased, true);
  assert.equal(workersStopped, 1);
  assert.deepEqual(await inspectLocalEmptyVault(idb), { hasVault: false, canStartOver: false });
});

test("start-over refuses to erase a vault that has saved items, sync state, or a passkey on this device", async () => {
  // Vault with a saved revision -> MUST refuse.
  const withItems = makeFakeIdb({
    "ward-ciphertext": {
      meta: { vault: { vaultId: "acct-1" } },
      revisions: { rev_1: { revisionId: "rev_1" } },
      pending: {},
      sync: {},
    },
  });
  assert.deepEqual(await inspectLocalEmptyVault(withItems), { hasVault: true, canStartOver: false });
  assert.equal(await eraseLocalEmptyVault(() => {}, withItems), false);
  assert.equal(withItems._dbs.has("ward-ciphertext"), true);

  // Vault that has synced -> MUST refuse.
  const synced = makeFakeIdb({
    "ward-ciphertext": {
      meta: { vault: { vaultId: "acct-2" } },
      revisions: {},
      pending: {},
      sync: { syncState: '{"cursor":1}' },
    },
  });
  assert.deepEqual(await inspectLocalEmptyVault(synced), { hasVault: true, canStartOver: false });
  assert.equal(await eraseLocalEmptyVault(() => {}, synced), false);

  // Empty vault that has a passkey (PRF) enrolled on this device -> MUST refuse.
  const withPrf = makeFakeIdb({
    "ward-ciphertext": {
      meta: { vault: { vaultId: "acct-3" } },
      revisions: {},
      pending: {},
      sync: {},
    },
    "ward-enroll": {
      prf: { this: { version: 1 } },
    },
  });
  assert.deepEqual(await inspectLocalEmptyVault(withPrf), { hasVault: true, canStartOver: false });
  assert.equal(await eraseLocalEmptyVault(() => {}, withPrf), false);
});

test("skipping Cloudflare shows Secret Key after enroll and moves to done_local after 'I have saved it'", async () => {
  const start = { ...initialSetupFlowState(true, false), phase: "password", skippedCloudflare: true };
  let provisionCalls = 0;
  const deps = {
    enroll: async () => ({ account: "acct-local", kit: "RK-LOCAL-ONLY" }),
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => { provisionCalls++; return "https://unexpected.workers.dev"; },
    resetCloudflare: () => {},
    isCloudflareConnected: () => false,
    isTokenPath: () => false,
    formatError: String,
  };
  const kitState = await submitEnrollment(start, "pw-local", deps);
  assert.equal(kitState.phase, "kit");
  assert.equal(kitState.kit?.secretKey, "RK-LOCAL-ONLY");
  const done = await acknowledgeKitAndProceed(kitState, deps);
  assert.equal(done.phase, "done_local");
  assert.equal(done.kit, null);
  assert.equal(provisionCalls, 0);
});
