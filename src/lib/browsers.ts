// The browsers the extension can reach this app from, as the engine serves them (`browser.*`). This file only names the
// calls and their shapes; no vault data passes through them.
import { engineCall, type EngineCommand } from "./engine";

/** `written` and `removed` answer a change; the others say how things stand. `foreign`: another program's entry, left alone. */
export type BrowserState = "written" | "removed" | "present" | "absent" | "foreign" | "failed" | "skipped" | "not_bundled";
export interface Browser { browser: string; state: BrowserState }

const call = async (method: EngineCommand): Promise<Browser[]> => (await engineCall<{ browsers: Browser[] }>(method)).browsers;

export const browsers = {
  status: () => call("browser.status"),
  install: () => call("browser.install"),
  remove: () => call("browser.remove"),
};
