import { test } from "node:test";
import assert from "node:assert/strict";
import { biqTools } from "../src/aiTools.mjs";
import { BiqError } from "../src/client.mjs";

const fakeClient = {
  brief: async () => ({ data: { data: { coins: [{ symbol: "btc" }] } }, payment: { transaction: "0xabc" } }),
  macro: async () => { throw new BiqError("price 250000 exceeds cap 50000", { code: "OVER_CAP" }); },
  calendar: async () => { throw new Error("boom"); },
};

test("exposes three tools with schemas", () => {
  const t = biqTools({ client: fakeClient });
  assert.deepEqual(Object.keys(t).sort(), ["eventCalendar", "macroIndicators", "marketBrief"]);
  for (const v of Object.values(t)) assert.equal(typeof v.execute, "function");
});

test("successful tool returns data and the payment tx", async () => {
  const r = await biqTools({ client: fakeClient }).marketBrief.execute({});
  assert.equal(r.ok, true);
  assert.equal(r.paidTx, "0xabc");
  assert.equal(r.data.coins[0].symbol, "btc");
});

test("BiqError becomes a readable tool result", async () => {
  const r = await biqTools({ client: fakeClient }).macroIndicators.execute({});
  assert.deepEqual([r.ok, r.code], [false, "OVER_CAP"]);
});

test("unexpected errors do not throw", async () => {
  const r = await biqTools({ client: fakeClient }).eventCalendar.execute({});
  assert.deepEqual([r.ok, r.code], [false, "UNKNOWN"]);
});
