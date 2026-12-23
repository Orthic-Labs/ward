// The window's copy of a secret goes to the shell's clipboard commands. The shell's side (clear only what is still ours)
// is a stand-in with the same rule. The lock and overtaken-copy rules are tested in @rightkit/vault-ui.
import assert from "node:assert/strict";
import { mock } from "node:test";
import { check } from "../extension/harness.ts";
import { answer } from "@rightkit/tauri-shell/test-support";

const { copySecret } = await import("../../src/lib/clipboard.ts");

let board = "";
let ours = "";
answer("clipboard_copy_secret", async ({ value }) => {
  board = ours = String(value);
  return true;
});
answer("clipboard_clear_secret", () => {
  if (board !== ours) return false;
  board = "";
  return true;
});
const settle = () => new Promise<void>((done) => setImmediate(done));

check("the clipboard clears after 30 seconds, and only what was copied here", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    await copySecret("synthetic-three");
    mock.timers.tick(29_999);
    await settle();
    assert.equal(board, "synthetic-three");
    mock.timers.tick(1);
    await settle();
    assert.equal(board, "");
    await copySecret("synthetic-four");
    board = "the person's own text";
    mock.timers.tick(30_000);
    await settle();
    assert.equal(board, "the person's own text");
  } finally {
    mock.timers.reset();
  }
});
