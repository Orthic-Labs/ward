// Pure state transitions for the `/setup` onboarding flow.
// Key safety invariant: once `enroll` has succeeded and produced an Emergency Kit,
// a failure in Cloudflare provisioning NEVER returns to the password form — it moves to
// `provision_failed` where the user can either retry Cloudflare setup on the already-enrolled
// vault or continue straight to their Emergency Kit without sync.

export type SetupPhase =
  | "cloudflare"
  | "password"
  | "unlock_existing"
  | "provisioning"
  | "provision_failed"
  | "reconnect_cloudflare"
  | "kit"
  | "sync_done";

export interface KitRecord {
  readonly account: string;
  readonly secretKey: string;
  readonly signInAddress: string;
}

export interface SetupFlowState {
  readonly phase: SetupPhase;
  readonly skippedCloudflare: boolean;
  readonly kit: KitRecord | null;
  readonly signInAddress: string;
  readonly usedTokenPath: boolean;
  readonly error: string;
}

export interface PreparedOwnerClaim {
  readonly ownerRootSignKey: string;
  readonly entryJson: string;
}

export interface SetupFlowDeps {
  readonly enroll: (password: string) => Promise<{ account: string; kit: string }>;
  readonly prepareOwnerClaim: () => Promise<PreparedOwnerClaim>;
  readonly provisionAndClaim: (claim: PreparedOwnerClaim) => Promise<string>;
  readonly resetCloudflare: () => void;
  readonly isCloudflareConnected: () => boolean;
  readonly isTokenPath: () => boolean;
  readonly formatError: (err: unknown) => string;
}

export function initialSetupFlowState(cloudflareWired: boolean, hasExistingVault: boolean): SetupFlowState {
  if (hasExistingVault) {
    return {
      phase: cloudflareWired ? "cloudflare" : "sync_done",
      skippedCloudflare: !cloudflareWired,
      kit: null,
      signInAddress: "",
      usedTokenPath: false,
      error: "",
    };
  }
  return {
    phase: cloudflareWired ? "cloudflare" : "password",
    skippedCloudflare: !cloudflareWired,
    kit: null,
    signInAddress: "",
    usedTokenPath: false,
    error: "",
  };
}

/**
 * Runs vault enrollment and (when Cloudflare was connected) Worker provisioning + owner claim.
 * Guarantees that once `enroll` succeeds, `kit` is preserved and any provisioning error lands on
 * `provision_failed` (never back on `password`).
 */
export async function submitEnrollmentAndProvision(
  current: SetupFlowState,
  password: string,
  deps: SetupFlowDeps,
  onStateChange?: (next: SetupFlowState) => void,
): Promise<SetupFlowState> {
  let enrolled: { account: string; kit: string };
  try {
    enrolled = await deps.enroll(password);
  } catch (err) {
    const failed: SetupFlowState = {
      ...current,
      phase: "password",
      error: deps.formatError(err),
    };
    onStateChange?.(failed);
    return failed;
  }

  const baseKit: KitRecord = {
    account: enrolled.account,
    secretKey: enrolled.kit,
    signInAddress: "",
  };

  if (current.skippedCloudflare || !deps.isCloudflareConnected()) {
    const done: SetupFlowState = {
      ...current,
      phase: "kit",
      kit: baseKit,
      signInAddress: "",
      error: "",
    };
    onStateChange?.(done);
    return done;
  }

  const usedTokenPath = deps.isTokenPath();
  const provisioning: SetupFlowState = {
    ...current,
    phase: "provisioning",
    kit: baseKit,
    usedTokenPath,
    error: "",
  };

  return provisionExistingVault(provisioning, deps, onStateChange);
}

/**
 * Provisions and claims Cloudflare sync for an already-enrolled, unlocked vault (either a retry
 * after `provision_failed` during initial setup, or an existing user turning on sync later).
 * Never calls `enroll` and never returns to `password`.
 */
export async function provisionExistingVault(
  current: SetupFlowState,
  deps: SetupFlowDeps,
  onStateChange?: (next: SetupFlowState) => void,
): Promise<SetupFlowState> {
  const usedTokenPath = current.usedTokenPath || deps.isTokenPath();
  const provisioning: SetupFlowState = {
    ...current,
    phase: "provisioning",
    usedTokenPath,
    error: "",
  };
  onStateChange?.(provisioning);

  try {
    const prepared = await deps.prepareOwnerClaim();
    const signInAddress = await deps.provisionAndClaim({
      ownerRootSignKey: prepared.ownerRootSignKey,
      entryJson: prepared.entryJson,
    });
    const nextKit = current.kit ? { ...current.kit, signInAddress } : null;
    const next: SetupFlowState = {
      ...provisioning,
      phase: nextKit ? "kit" : "sync_done",
      kit: nextKit,
      signInAddress,
      usedTokenPath,
      error: "",
    };
    onStateChange?.(next);
    return next;
  } catch (err) {
    const failed: SetupFlowState = {
      ...provisioning,
      phase: "provision_failed",
      error: deps.formatError(err),
    };
    onStateChange?.(failed);
    return failed;
  }
}

/** Leaves Cloudflare provisioning failed state and shows the already-created Emergency Kit without sync. */
export function continueWithoutSync(current: SetupFlowState, resetCloudflare: () => void): SetupFlowState {
  resetCloudflare();
  return {
    ...current,
    phase: current.kit ? "kit" : "sync_done",
    skippedCloudflare: true,
    error: "",
  };
}

/** Enters Cloudflare reconnect screen to retry provisioning without re-enrolling. */
export function startProvisionRetry(current: SetupFlowState, resetCloudflare: () => void): SetupFlowState {
  resetCloudflare();
  return {
    ...current,
    phase: "reconnect_cloudflare",
    skippedCloudflare: false,
    error: "",
  };
}
