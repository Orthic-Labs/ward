// The owner decides on what the window says the agent receives, so it must not promise more than the engine keeps.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AGENT_COPY, approvalWords } from "../../src/copy/agents.ts";

const said = (use?: string, operation = "connector_call") => approvalWords({ operation, ...(use === undefined ? {} : { checked: { use } }) });
const PROMISE = /does not receive the (password|key)/;

test("only a use that keeps the secret in Ward says the agent does not receive it", () => {
  for (const use of ["call", "proxy", "ssh_sign"]) assert.match(said(use).gets, PROMISE, use);
  for (const use of ["token", "run", "fill"]) {
    assert.doesNotMatch(said(use).gets, PROMISE, use);
    assert.ok(said(use).warn, use);
  }
  assert.match(said("token").gets, /receives a working token/);
  assert.match(said("run").gets, /receives the stored password, token or key/);
  assert.match(AGENT_COPY.outputWarning, /can contain the password, token or key/);
});

test("a use this version does not know promises nothing", () => {
  for (const words of [said("a_newer_use"), said("toString"), said()]) assert.deepEqual(words, AGENT_COPY.unknownUse);
  assert.equal(said(undefined, "ssh_sign"), AGENT_COPY.approvalUses.ssh_sign);
});
