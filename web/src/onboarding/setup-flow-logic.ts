// Pure state transitions for the Ward sign-up and Cloudflare sync setup flow.
//
// Order & safety invariants:
// 1. New vault sign-up starts on `/` (`password` -> `kit` -> optional `cloudflare` -> `sync_done` -> open vault directly!).
// 2. Immediately after `enroll` succeeds, the Secret Key is shown on `kit` and the user MUST confirm
//    "I have saved it" (`acknowledgeKitAndProceed`) BEFORE any Cloudflare setup starts.
// 3. When sign-up finishes (via Cloudflare OAuth popup, API token, or "Do this later"), the unlocked
//    vault opens directly on `/` (`openVault`) with zero page reload and zero Secret Key re-entry.
// 4. The sign-in address is shown on `sync_done`. A failure in Cloudflare provisioning lands on
//    `provision_failed` (never back on `password`), allowing retry or opening the vault without sync.

export type SetupPhase =
  | "password"
  | "kit"
  | "cloudflare"
  | "unlock_existing"
  | "provisioning"
  | "provision_failed"
  | "reconnect_cloudflare"
  | "sync_done"
  | "open_vault";

export interface KitRecord {
  readonly account: string;
  readonly secretKey: string;
}

export interface SetupFlowState {
  readonly phase: SetupPhase;
  readonly account: string | undefined;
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
  readonly isCloudflareWired: () => boolean;
  readonly isCloudflareConnected: () => boolean;
  readonly isTokenPath: () => boolean;
  readonly formatError: (err: unknown) => string;
}

export function initialSignUpFlowState(cloudflareWired: boolean, hasExistingVault: boolean): SetupFlowState {
  if (hasExistingVault) {
    return {
      phase: cloudflareWired ? "cloudflare" : "open_vault",
      account: undefined,
      enrolled: true,
      skippedCloudflare: !cloudflareWired,
      kit: null,
      signInAddress: "",
      usedTokenPath: false,
      error: "",
    };
  }
  return {
    phase: "password",
    account: undefined,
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
 * saved BEFORE any Cloudflare setup begins. Never calls `prepareOwnerClaim` or `provisionAndClaim`.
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
    account: enrolled.account,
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
 * Drops the Secret Key from UI state, then moves to `cloudflare` (when wired) or directly to
 * `open_vault` (matching `main`).
 */
export function acknowledgeKitAndContinue(
  current: SetupFlowState,
  cloudflareWired: boolean,
): SetupFlowState {
  const withoutKit: SetupFlowState = {
    ...current,
    enrolled: true,
    kit: null,
    error: "",
  };
  if (!cloudflareWired || withoutKit.skippedCloudflare) {
    return {
      ...withoutKit,
      phase: "open_vault",
    };
  }
  return {
    ...withoutKit,
    phase: "cloudflare",
  };
}

/**
 * Provisions and claims Cloudflare sync for an already-enrolled, unlocked vault (after the user
 * saved their Emergency Kit, on retry after `provision_failed`, or when an existing user turns on
 * sync). Never calls `enroll`, never returns to `password`, and lands on `sync_done` with
 * `signInAddress` on success.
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

/** Records successful provisioning from the isolated `/setup/` OAuth popup. */
export function completePopupProvision(current: SetupFlowState, signInAddress: string): SetupFlowState {
  return {
    ...current,
    phase: "sync_done",
    enrolled: true,
    kit: null,
    signInAddress,
    usedTokenPath: false,
    error: "",
  };
}

/** Records a provisioning failure from the isolated `/setup/` OAuth popup. */
export function failPopupProvision(current: SetupFlowState, message: string): SetupFlowState {
  return {
    ...current,
    phase: "provision_failed",
    enrolled: true,
    kit: null,
    error: message,
  };
}

/** Skips Cloudflare (or leaves failed state) and opens the already-unlocked vault directly. */
export function continueWithoutSync(current: SetupFlowState, resetCloudflare: () => void): SetupFlowState {
  resetCloudflare();
  return {
    ...current,
    phase: "open_vault",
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
