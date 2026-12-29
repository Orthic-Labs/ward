import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  acknowledgeKitAndContinue,
  completePopupProvision,
  continueWithoutSync,
  failPopupProvision,
  initialSignUpFlowState,
  provisionExistingVault,
  startProvisionRetry,
  submitEnrollment,
} from "../src/onboarding/setup-flow-logic.ts";
import {
  capturePopupNonce,
  clearPopupNonce,
  createPopupBridgeClient,
  openCloudflareOAuthPopup,
} from "../src/onboarding/cf-popup-bridge.ts";
import { CLOUDFLARE_OAUTH_PUBLIC } from "../src/onboarding/config.ts";

const CLAIM = {
  ownerRootSignKey: "a".repeat(64),
  entryJson: '{"seq":1}',
};

function makeFakeBroadcastBus() {
  const channelsByName = new Map();
  return function createChannel(name) {
    if (!channelsByName.has(name)) channelsByName.set(name, new Set());
    const peers = channelsByName.get(name);
    const ch = {
      onmessage: null,
      postMessage(data) {
        for (const peer of peers) {
          if (peer !== ch) {
            queueMicrotask(() => peer.onmessage?.({ data }));
          }
        }
      },
      close() {
        peers.delete(ch);
      },
    };
    peers.add(ch);
    return ch;
  };
}

test("new vault flow: password -> Secret Key shown before Cloudflare -> 'I have saved it' -> Cloudflare -> sync_done -> open_vault directly", async () => {
  let enrollCalls = 0;
  let prepareCalls = 0;
  let provisionCalls = 0;
  const start = initialSignUpFlowState(true, false);
  assert.equal(start.phase, "password");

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
    isCloudflareWired: () => true,
    isCloudflareConnected: () => true,
    isTokenPath: () => true,
    formatError: (e) => (e instanceof Error ? e.message : String(e)),
  };

  // Step 1: enroll lands directly on `kit` with Secret Key; Cloudflare provisioning has NOT started.
  const afterEnroll = await submitEnrollment(start, "correct-horse-battery-staple", deps);
  assert.equal(enrollCalls, 1);
  assert.equal(prepareCalls, 0);
  assert.equal(provisionCalls, 0);
  assert.equal(afterEnroll.phase, "kit");
  assert.equal(afterEnroll.account, "acct-1");
  assert.deepEqual(afterEnroll.kit, { account: "acct-1", secretKey: "RK-SECRET-KEY-1" });

  // Step 2: user clicks "I have saved it" -> Secret Key dropped -> moves to Cloudflare step (still unlocked on /).
  const cfStep = acknowledgeKitAndContinue(afterEnroll, true);
  assert.equal(cfStep.phase, "cloudflare");
  assert.equal(cfStep.kit, null);
  assert.equal(cfStep.account, "acct-1");

  // Step 3: Token path provisions and claims -> sync_done with signInAddress + token reminder.
  const synced = await provisionExistingVault(cfStep, deps);
  assert.equal(enrollCalls, 1);
  assert.equal(prepareCalls, 1);
  assert.equal(provisionCalls, 1);
  assert.equal(synced.phase, "sync_done");
  assert.equal(synced.account, "acct-1");
  assert.equal(synced.signInAddress, "https://ward-sync.user.workers.dev");
  assert.equal(synced.usedTokenPath, true);
});

test("when CLOUDFLARE_SETUP_WIRED=false or user clicks 'Do this later', sign-up transitions straight to open_vault", async () => {
  const start = initialSignUpFlowState(false, false);
  const deps = {
    enroll: async () => ({ account: "acct-local", kit: "RK-LOCAL-1" }),
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => "https://unused.workers.dev",
    resetCloudflare: () => {},
    isCloudflareWired: () => false,
    isCloudflareConnected: () => false,
    isTokenPath: () => false,
    formatError: String,
  };
  const kit = await submitEnrollment(start, "pw-local", deps);
  assert.equal(kit.phase, "kit");
  const opened = acknowledgeKitAndContinue(kit, false);
  assert.equal(opened.phase, "open_vault");
  assert.equal(opened.account, "acct-local");
  assert.equal(opened.kit, null);

  // Also with Cloudflare wired when user skips on Step 3 ("Do this later"):
  const wiredKit = await submitEnrollment(initialSignUpFlowState(true, false), "pw-skip", deps);
  const wiredCf = acknowledgeKitAndContinue(wiredKit, true);
  assert.equal(wiredCf.phase, "cloudflare");
  const skipped = continueWithoutSync(wiredCf, () => {});
  assert.equal(skipped.phase, "open_vault");
  assert.equal(skipped.account, "acct-local");
});

test("provisioning failure lands on provision_failed (never password), retries without re-enrolling, or opens vault without sync", async () => {
  let enrollCalls = 0;
  let resetCalls = 0;
  const kit = await submitEnrollment(initialSignUpFlowState(true, false), "pw-fail", {
    enroll: async () => {
      enrollCalls++;
      return { account: "acct-fail", kit: "RK-FAIL-1" };
    },
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => { throw new Error("must not run before kit confirmation"); },
    resetCloudflare: () => {},
    isCloudflareWired: () => true,
    isCloudflareConnected: () => true,
    isTokenPath: () => false,
    formatError: String,
  });
  const cfStep = acknowledgeKitAndContinue(kit, true);

  const failed = await provisionExistingVault(cfStep, {
    enroll: async () => { throw new Error("enroll must not run again"); },
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => { throw new Error("Cloudflare D1 error (HTTP 500)"); },
    resetCloudflare: () => { resetCalls++; },
    isCloudflareWired: () => true,
    isCloudflareConnected: () => true,
    isTokenPath: () => false,
    formatError: (e) => (e instanceof Error ? e.message : String(e)),
  });
  assert.equal(failed.phase, "provision_failed");
  assert.equal(failed.account, "acct-fail");
  assert.match(failed.error, /Cloudflare D1 error/);

  const retry = startProvisionRetry(failed, () => { resetCalls++; });
  assert.equal(retry.phase, "reconnect_cloudflare");
  assert.equal(resetCalls, 1);

  const ok = await provisionExistingVault(retry, {
    enroll: async () => { enrollCalls++; throw new Error("never"); },
    prepareOwnerClaim: async () => CLAIM,
    provisionAndClaim: async () => "https://ward-sync.retry.workers.dev",
    resetCloudflare: () => {},
    isCloudflareWired: () => true,
    isCloudflareConnected: () => true,
    isTokenPath: () => false,
    formatError: String,
  });
  assert.equal(enrollCalls, 1);
  assert.equal(ok.phase, "sync_done");
  assert.equal(ok.signInAddress, "https://ward-sync.retry.workers.dev");

  const skipAfterFail = continueWithoutSync(failed, () => { resetCalls++; });
  assert.equal(skipAfterFail.phase, "open_vault");
  assert.equal(skipAfterFail.account, "acct-fail");
});

test("OAuth popup BroadcastChannel bridge relays only public claim/origin and opens vault directly without reloading", async () => {
  const createChannel = makeFakeBroadcastBus();
  let openedUrl = "";
  let pinnedOrigin = "";
  let doneAddress = "";
  let failedMsg = "";

  const handle = openCloudflareOAuthPopup(
    {
      prepareOwnerClaim: async () => CLAIM,
      pinOrigin: async (origin) => { pinnedOrigin = origin; },
      verifyOwnership: async (origin) => origin === "https://ward-sync.popup.workers.dev",
      onDone: (addr) => { doneAddress = addr; },
      onError: (msg) => { failedMsg = msg; },
      onCancelled: () => {},
    },
    {
      createChannel,
      openWindow: (url) => {
        openedUrl = url;
        return { closed: false, close() {} };
      },
    },
  );
  assert.ok(handle);
  assert.match(openedUrl, /^\/setup\/\?popup=[0-9a-f]{32}$/);

  const fakeStorage = new Map();
  const storage = {
    getItem: (k) => fakeStorage.get(k) ?? null,
    setItem: (k, v) => { fakeStorage.set(k, v); },
    removeItem: (k) => { fakeStorage.delete(k); },
  };
  const nonce = capturePopupNonce(`https://ward.example${openedUrl}`, storage);
  assert.ok(nonce);
  // Survives OAuth redirect reload when `?popup=` is replaced by `?code=...`
  assert.equal(capturePopupNonce("https://ward.example/setup/?code=abc&state=xyz", storage), nonce);

  const popup = createPopupBridgeClient(nonce, createChannel);
  const claim = await popup.requestOwnerClaim();
  assert.deepEqual(claim, CLAIM);
  assert.equal(await popup.verifyOwnership("https://ward-sync.popup.workers.dev"), true);
  await popup.pinOrigin("https://ward-sync.popup.workers.dev");
  assert.equal(pinnedOrigin, "https://ward-sync.popup.workers.dev");

  popup.sendDone("https://ward-sync.popup.workers.dev");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(doneAddress, "https://ward-sync.popup.workers.dev");
  assert.equal(failedMsg, "");

  clearPopupNonce(storage);
  assert.equal(capturePopupNonce("https://ward.example/setup/", storage), null);
  popup.close();

  const stateAfterPopup = completePopupProvision(
    { ...initialSignUpFlowState(true, false), phase: "cloudflare", account: "acct-oauth", enrolled: true },
    doneAddress,
  );
  assert.equal(stateAfterPopup.phase, "sync_done");
  assert.equal(stateAfterPopup.usedTokenPath, false);
  assert.equal(stateAfterPopup.signInAddress, "https://ward-sync.popup.workers.dev");

  const stateAfterErr = failPopupProvision(stateAfterPopup, "OAuth denied");
  assert.equal(stateAfterErr.phase, "provision_failed");
  assert.equal(stateAfterErr.error, "OAuth denied");

  // Blocked popup returns null cleanly so UI can offer token fallback.
  const blocked = openCloudflareOAuthPopup(
    {
      prepareOwnerClaim: async () => CLAIM,
      pinOrigin: async () => {},
      verifyOwnership: async () => false,
      onDone: () => {},
      onError: () => {},
      onCancelled: () => {},
    },
    { createChannel, openWindow: () => null },
  );
  assert.equal(blocked, null);
});

test("private OAuth client stays hidden (token path only) until explicitly promoted to public", () => {
  assert.equal(CLOUDFLARE_OAUTH_PUBLIC, false);
});

test("boundary rule: Ward never opens RightKit IndexedDB stores directly", () => {
  const webSrc = fileURLToPath(new URL("../src/", import.meta.url));
  assert.equal(existsSync(`${webSrc}lib/local-vault-reset.ts`), false);
  for (const dir of ["onboarding", "ui"]) {
    for (const file of readdirSync(`${webSrc}${dir}`)) {
      if (!file.endsWith(".ts") && !file.endsWith(".tsx")) continue;
      const content = readFileSync(`${webSrc}${dir}/${file}`, "utf8");
      assert.doesNotMatch(content, /\bindexedDB\b/, `${dir}/${file} must not touch indexedDB directly`);
    }
  }
});
