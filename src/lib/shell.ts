// The native shell for @rightkit/react-shell. Window controls, external links and native menu actions all go through
// @rightkit/tauri-shell (the renderer side of the rightkit-tauri-shell crate); the renderer never imports
// @tauri-apps/api/window, and the capability file grants no core:window permission.
import type { AppShellBridge } from "@rightkit/react-shell";
import { isTauri } from "@rightkit/platform-ui";
import { createShell } from "@rightkit/tauri-shell";

// createShell() throws outside a Tauri webview, so a plain browser preview has no shell and the frame renders without native controls.
export const shell = isTauri() ? createShell() : undefined;
export const shellBridge: AppShellBridge | undefined = shell?.bridge();

/** Tell the host the renderer listens, so it delivers the links that waited. The shell shows the window itself, earlier. No-op outside Tauri. */
export async function shellReady(): Promise<void> {
  await shell?.ready();
}
