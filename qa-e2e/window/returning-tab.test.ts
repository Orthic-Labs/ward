// Sign-up and recovery both leave for Cloudflare. Any site can open another Ward tab with an address of its choice
// meanwhile; that tab must neither take the answer nor end the trip.
import assert from "node:assert/strict";
import { test } from "node:test";
import { redirectRecord } from "../../web/src/lib/redirect-record.ts";

const storage = () => {
  const held = new Map<string, string>();
  return { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => void held.set(k, v), removeItem: (k: string) => void held.delete(k) } as Storage;
};

test("only the tab that left has the record, and another tab leaves it alone", () => {
  const [browser, tabA, tabB] = [storage(), storage(), storage()];
  const left = redirectRecord(browser, tabA, "sealed", "tab-key");
  const other = redirectRecord(browser, tabB, "sealed", "tab-key");
  left.keep("made-up-key", "made-up-record");

  assert.equal(other.read(), undefined);
  tabB.setItem("tab-key", "");
  assert.equal(other.read(), undefined);

  assert.deepEqual(left.read(), { tabKey: "made-up-key", sealed: "made-up-record" });
  left.forget();
  assert.equal(left.read(), undefined);
});
