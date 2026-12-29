// Pure state transitions for the `/setup` onboarding flow.
// Key safety invariant: immediately after `enroll` succeeds, the Secret Key is shown on the `kit`
// screen and the user MUST confirm "I have saved it" (`acknowledgeKitAndProceed`) BEFORE
// Cloudflare provisioning starts. That way, if the tab reloads or closes mid-provisioning or on a
// failure screen, the user already holds their Secret Key. The sign-in address is shown on the
// final `sync_done` screen after provisioning succeeds.

export type SetupPhase =
  | "cloudflare"
  | "password"
  | "kit"
  | "unlock_existing"
  | "provisioning"
  | "provision_failed"
  | "reconnect_cloudflare"
  | "sync_done"
  | "done_local";

export interface KitRecord {
  readonly account: string;
  readonly secretKey: string;
}

export interface SetupFlowState {
  readonly phase: SetupPhase;
  readonly enrolled: boolean;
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
      phase: cloudflareWired ? "cloudflare" : "done_local",
      enrolled: true,
      skippedCloudflare: !cloudflareWired,
      kit: null,
      signInAddress: "",
      usedTokenPath: false,
      error: "",
    };
  }
  return {
    phase: cloudflareWired ? "cloudflare" : "password",
    enrolled: false,
    skippedCloudflare: !cloudflareWired,
    kit: null,
    signInAddress: "",
    usedTokenPath: false,
    error: "",
  };
}

/**
 * Enrolls the new browser vault and IMMEDIATELY moves to `kit` so the Secret Key is shown and
 * saved BEFORE any Cloudflare provisioning begins. Never calls `prepareOwnerClaim` or
 * `provisionAndClaim`.
 */
export async function submitEnrollment(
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

  const kitState: SetupFlowState = {
    ...current,
    phase: "kit",
    enrolled: true,
    kit: {
      account: enrolled.account,
      secretKey: enrolled.kit,
    },
    signInAddress: "",
    error: "",
  };
  onStateChange?.(kitState);
  return kitState;
}

/**
 * Called ONLY after the user clicks "I have saved it" on the Emergency Kit screen.
 * Drops the Secret Key from UI state, then starts Cloudflare provisioning (if connected) or
 * finishes local-only setup (`done_local`).
 */
export async function acknowledgeKitAndProceed(
  current: SetupFlowState,
  deps: SetupFlowDeps,
  onStateChange?: (next: SetupFlowState) => void,
): Promise<SetupFlowState> {
  const withoutKit: SetupFlowState = {
    ...current,
    enrolled: true,
    kit: null,
    error: "",
  };

  if (withoutKit.skippedCloudflare || !deps.isCloudflareConnected()) {
    const done: SetupFlowState = {
      ...withoutKit,
      phase: "done_local",
    };
    onStateChange?.(done);
    return done;
  }

  return provisionExistingVault(withoutKit, deps, onStateChange);
}

/**
 * Provisions and claims Cloudflare sync for an already-enrolled, unlocked vault (either right
 * after the user confirmed saving their Emergency Kit, on retry after `provision_failed`, or when
 * an existing user turns on sync later). Never calls `enroll`, never returns to `password`, and
 * lands on `sync_done` with `signInAddress` on success.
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
    enrolled: true,
    kit: null,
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
    const next: SetupFlowState = {
      ...provisioning,
      phase: "sync_done",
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

/** Leaves Cloudflare provisioning failed state without re-enrolling and returns to the vault. */
export function continueWithoutSync(current: SetupFlowState, resetCloudflare: () => void): SetupFlowState {
  resetCloudflare();
  return {
    ...current,
    phase: "done_local",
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
