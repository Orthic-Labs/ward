import { createAutoUpdateClient, tauriUpdateCheck } from "@rightkit/app-update";
import { check } from "@tauri-apps/plugin-updater";

// Policy (patch vs update tier, eligibility) and the host adapter are @rightkit/app-update's; the app names the plugin's
// `check`. Licensed apps add `isEligible`/`getHeaders` from their license client.
export const updates = createAutoUpdateClient({ check: tauriUpdateCheck(check) });
