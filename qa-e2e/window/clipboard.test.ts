// What the window does with a copied secret when the vault locks or the time is up. The shell's side (clear only what is
// still ours) is a stand-in with the same rule.
import assert from "node:assert/strict";
import { mock } from "node:test";
import { check } from "../extension/harness.ts";
import { answer } from "./shell.ts";

const { clearIfOurs, copySecret } = await import("../../src/lib/clipboard.ts");

let board = "";
let ours = "";
let hold: Promise<void> | undefined;
answer("clipboard_copy_secret", async ({ value }) => {
  await hold;
  board = ours = String(value);
  return true;
});
answer("clipboard_clear_secret", () => {
  if (board !== ours) return false;
  board = "";
  return true;
});
const settle = () => new Promise<void>((done) => setImmediate(done));

check("a lock while a copy is under way leaves nothing on the clipboard", async () => {
  let release: () => void = () => undefined;
  hold = new Promise((done) => { release = done; });
  const copy = copySecret("synthetic-one");
  await clearIfOurs();
  release();
  await assert.rejects(copy);
  hold = undefined;
  assert.equal(board, "");
});

check("a lock while the secret is still being read stops the copy", async () => {
  board = "the person's own text";
  let give: (value: string) => void = () => undefined;
  const copy = copySecret(() => new Promise<string>((done) => { give = done; }));
  await clearIfOurs();
  give("synthetic-two");
  await assert.rejects(copy);
  assert.equal(board, "the person's own text");
});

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
