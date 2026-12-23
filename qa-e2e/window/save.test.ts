// Which windows may reach the vault and the clipboard, read from the app's own configuration and shell. The save round
// trip is tested in @rightkit/vault-ui and rightkit-password-vault.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { check } from "../extension/harness.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

check("only the main window may reach the vault or the clipboard", () => {
  const windows = JSON.parse(read("../../src-tauri/tauri.conf.json")).app.windows.map((w: { label: string }) => w.label);
  assert.deepEqual(windows, ["main"]);
  assert.deepEqual(JSON.parse(read("../../src-tauri/capabilities/default.json")).windows, ["main"]);
  assert.match(read("../../src-tauri/src/services.rs"), /TRUSTED_WINDOWS: [^=]*= &?\["main"\]/);
  // The engine call and the secret clipboard are the shell's own commands: this guard limits them to the trusted windows.
  const services = read("../../src-tauri/src/services.rs");
  assert.match(services, /ServiceTrust::for_labels\(TRUSTED_WINDOWS\)/);
  assert.match(services, /\.guard_shell_commands\(trust\(\)\)/);
  assert.match(read("../../src-tauri/src/lib.rs"), /rightkit_tauri_shell::handler!\[\]/);
});
