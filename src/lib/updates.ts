import { createAutoUpdateClient, tauriUpdateCheck } from "@rightkit/app-update";
import { relaunchForUpdate } from "@rightkit/app-update/native";
import { getPlatform } from "@rightkit/platform-ui";
import { invoke } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";

// Policy (patch vs update tier, eligibility) and the host adapter are @rightkit/app-update's; the app names the plugin's
// `check`. Licensed apps add `isEligible`/`getHeaders` from their license client.
export const updates = createAutoUpdateClient({ check: tauriUpdateCheck(check) });

/** Restarts into an installed update: RightKit's shell helper, and the process plugin where it has none. */
export const restartForUpdate = () => relaunchForUpdate({ invoke }, { linux: { platform: getPlatform, relaunch } });
