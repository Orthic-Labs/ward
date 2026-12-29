import test from "node:test";
import assert from "node:assert/strict";
import {
  continueWithoutSync,
  initialSetupFlowState,
  provisionExistingVault,
  startProvisionRetry,
  submitEnrollmentAndProvision,
} from "../src/onboarding/setup-flow-logic.ts";

const CLAIM = {
  ownerRootSignKey: "a".repeat(64),
  entryJson: '{"seq":1}',
};

test("after enroll succeeds, provisionAndClaim failure goes to provision_failed (never password) and kit is preserved", async () => {
  let enrollCalls = 0;
  let resetCalls = 0;
  const phases = [];
  const start = { ...initialSetupFlowState(true, false), phase: "password", skippedCloudflare: false };

  const afterFail = await submitEnrollmentAndProvision(
    start,
    "correct-horse-battery-staple",
    {
      enroll: async () => {
        enrollCalls++;
        return { account: "acct-1", kit: "RK-SECRET-KEY-1" };
      },
      prepareOwnerClaim: async () => CLAIM,
      provisionAndClaim: async () => {
        throw new Error("Cloudflare D1 error (HTTP 500)");
      },
      resetCloudflare: () => { resetCalls++; },
      isCloudflareConnected: () => true,
      isTokenPath: () => false,
      formatError: (e) => (e instanceof Error ? e.message : String(e)),
    },
    (next) => phases.push(next.phase),
  );

  assert.equal(enrollCalls, 1);
  assert.deepEqual(phases, ["provisioning", "provision_failed"]);
  assert.equal(afterFail.phase, "provision_failed");
  assert.notEqual(afterFail.phase, "password");
  assert.deepEqual(afterFail.kit, { account: "acct-1", secretKey: "RK-SECRET-KEY-1", signInAddress: "" });
  assert.match(afterFail.error, /Cloudflare D1 error/);

  // Path A: user chooses "Continue without sync" -> MUST show Emergency Kit with account + secretKey.
  const withoutSync = continueWithoutSync(afterFail, () => { resetCalls++; });
  assert.equal(resetCalls, 1);
  assert.equal(withoutSync.phase, "kit");
  assert.equal(withoutSync.skippedCloudflare, true);
  assert.deepEqual(withoutSync.kit, { account: "acct-1", secretKey: "RK-SECRET-KEY-1", signInAddress: "" });

  // Path B: user chooses "Try connecting Cloudflare again" -> retries without re-enrolling and shows kit with signInAddress.
  const reconnecting = startProvisionRetry(afterFail, () => { resetCalls++; });
  assert.equal(reconnecting.phase, "reconnect_cloudflare");
  assert.deepEqual(reconnecting.kit, { account: "acct-1", secretKey: "RK-SECRET-KEY-1", signInAddress: "" });

  const afterRetry = await provisionExistingVault(reconnecting, {
    enroll: async () => {
      enrollCalls++;
      throw new Error("enroll must never be called on retry");
    },
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => "https://ward-sync.user.workers.dev",
    resetCloudflare: () => {},
    isCloudflareConnected: () => true,
    isTokenPath: () => true,
    formatError: (e) => (e instanceof Error ? e.message : String(e)),
  });

  assert.equal(enrollCalls, 1);
  assert.equal(afterRetry.phase, "kit");
  assert.equal(afterRetry.usedTokenPath, true);
  assert.deepEqual(afterRetry.kit, {
    account: "acct-1",
    secretKey: "RK-SECRET-KEY-1",
    signInAddress: "https://ward-sync.user.workers.dev",
  });
});

test("existing unlocked vault turning on sync skips enroll and lands on sync_done with signInAddress", async () => {
  let enrollCalls = 0;
  const start = initialSetupFlowState(true, true);
  assert.equal(start.phase, "cloudflare");
  assert.equal(start.kit, null);

  const done = await provisionExistingVault(start, {
    enroll: async () => {
      enrollCalls++;
      throw new Error("enroll must not run for existing vault");
    },
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => "https://ward-sync.existing.workers.dev",
    resetCloudflare: () => {},
    isCloudflareConnected: () => true,
    isTokenPath: () => false,
    formatError: (e) => (e instanceof Error ? e.message : String(e)),
  });

  assert.equal(enrollCalls, 0);
  assert.equal(done.phase, "sync_done");
  assert.equal(done.signInAddress, "https://ward-sync.existing.workers.dev");
  assert.equal(done.usedTokenPath, false);
});
