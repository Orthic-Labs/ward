// The renderer side of the host services the shell registers in src-tauri/src/services.rs, all trusted for the main window
// only: settings (M10, @rightkit/settings-ui over `rightkit_settings_*`), the native legal receipt (M14, @rightkit/onboarding
// over `rightkit_legal_receipt_*`) and the licence (M12, @rightkit/license over `rightkit_license_*`). Native code owns every
// store, the receipt's time and every licence credential; the renderer gets views and fixed error codes.
import { listen } from "@tauri-apps/api/event";
import { createLicenseClient, licenseMessage, licensingEnabled as licensingConfigured } from "@rightkit/license";
import { createNativeLegalReceiptPort, licenseBackendFromView } from "@rightkit/onboarding";
import { createShellBackends } from "@rightkit/settings-ui/shell-adapter";
import { isTauri } from "@rightkit/platform-ui";
import { lazyTauriTransport } from "@rightkit/tauri-shell";
import { invoke } from "./host";

// Nothing of the webview is read until a call, so this also loads in a plain browser preview.
const transport = lazyTauriTransport({ invoke });

/** Settings backend: `load`, `patch(expectedRevision)`, `describe`, `reset` and change events. */
export const settings = createShellBackends(transport).settings;

/** The legal receipt: the native service stamps the acceptance time and checks the declaration against its manifest. */
export const legalReceipt = createNativeLegalReceiptPort({ invoke });

/** The licence client. Until the app registers its appKey, host and key natively, `status()` reports `mode: "disabled"`. */
export const license = createLicenseClient({ invoke, listen });

/** The onboarding licence step's backend; trials are offered only once licensing is configured. */
export const licenseBackend = licenseBackendFromView(license, { messageText: licenseMessage });

/** Licensing is configured natively (a registered appKey, host and key). Outside Tauri there is no licence. */
export const licensingEnabled = (): Promise<boolean> => licensingConfigured(license, isTauri);
