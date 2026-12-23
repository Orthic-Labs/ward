// One state-changing command, from the window's side. `save.json` holds the request, the answer and the refusal; the
// engine's side of the same file is `qa-e2e/crates/contracts/tests/window_save.rs`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { invoke } from "@tauri-apps/api/core";
import { createEngineCall, createVaultClient, EngineError } from "@rightkit/vault-ui";
import { check } from "../extension/harness.ts";
import { answer, calls } from "./shell.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const shared = JSON.parse(read("./save.json"));
const vault = createVaultClient(
  createEngineCall((cmd, input) => invoke<unknown>("rk_shell_engine_call", { method: cmd, params: input })),
);

check("the window sends the save the engine is tested with, and reads its answer", async () => {
  answer("rk_shell_engine_call", () => shared.answer);
  const saved = await vault.save(shared.input);
  assert.deepEqual(calls.at(-1), {
    command: "rk_shell_engine_call",
    args: { method: shared.command, params: shared.input },
  });
  assert.equal(saved.title, shared.answer.title);
  assert.equal(saved.revision, shared.answer.revision);
});

check("a refused save reaches the window with its code", async () => {
  answer("rk_shell_engine_call", () => Promise.reject(`${shared.refusedCode}: synthetic refusal`));
  await assert.rejects(vault.save(shared.input), (e: unknown) => e instanceof EngineError && e.code === shared.refusedCode);
});

check("only the main window may reach the vault or the clipboard", () => {
  const windows = JSON.parse(read("../../src-tauri/tauri.conf.json")).app.windows.map((w: { label: string }) => w.label);
  assert.deepEqual(windows, ["main"]);
  assert.deepEqual(JSON.parse(read("../../src-tauri/capabilities/default.json")).windows, ["main"]);
  assert.match(read("../../src-tauri/src/services.rs"), /TRUSTED_WINDOWS: [^=]*= &?\["main"\]/);
  // The engine call is the shell's own command: this guard is what limits it to the trusted windows.
  const services = read("../../src-tauri/src/services.rs");
  assert.match(services, /ServiceTrust::for_labels\(TRUSTED_WINDOWS\)/);
  assert.match(services, /\.guard_shell_commands\(trust\(\)\)/);
  const shell = read("../../src-tauri/src/lib.rs");
  for (const command of ["clipboard_copy_secret", "clipboard_clear_secret"]) {
    const body = shell.split(`fn ${command}(`)[1]?.split("\n}\n")[0] ?? "";
    assert.match(body, /if !services::TRUSTED_WINDOWS\.contains\(&window\.label\(\)\) \{\s*return Err/, command);
  }
});
