import { test } from "node:test";
import assert from "node:assert/strict";
import { biqTools } from "../src/aiTools.mjs";
import { BiqError } from "../src/client.mjs";

const fakeClient = {
  brief: async () => ({ data: { data: { coins: [{ symbol: "btc" }] } }, payment: { transaction: "0xabc" } }),
  macro: async () => { throw new BiqError("price 250000 exceeds cap 50000", { code: "OVER_CAP" }); },
  calendar: async () => { throw new Error("boom"); },
};

test("exposes four tools with schemas", () => {
  const t = biqTools({ client: fakeClient });
  assert.deepEqual(Object.keys(t).sort(), ["eventCalendar", "macroIndicators", "marketBrief", "preTradeCheck"]);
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

test("preTradeCheck: WAIT on a near high-importance event, calendar only for long horizons", async () => {
  const soon = new Date(Date.now() + 2 * 3600e3);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(soon).map((x) => [x.type, x.value]));
  let calCalls = 0;
  const client = {
    brief: async () => ({ data: { data: { asOf: "t", flags: [], coins: [{ symbol: "eth", price: 1500, change24h: 1 }], events: [{ date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, title: "CPI", importance: 3 }] } }, payment: { transaction: "0xb" } }),
    calendar: async () => { calCalls++; return { data: { data: [] }, payment: { transaction: "0xc" } }; },
  };
  const tools = biqTools({ client });
  const r = await tools.preTradeCheck.execute({ asset: "eth", horizonHours: 24 });
  assert.equal(r.verdict, "WAIT");
  assert.deepEqual(r.paidTx, ["0xb"]);
  assert.equal(calCalls, 0);
  const r2 = await tools.preTradeCheck.execute({ asset: "eth", horizonHours: 72 });
  assert.equal(calCalls, 1);
  assert.deepEqual(r2.paidTx, ["0xb", "0xc"]);
});

test("preTradeCheck: payment errors come back as tool results", async () => {
  const r = await biqTools({ client: { brief: async () => { throw new BiqError("x", { code: "OVER_CAP" }); } } }).preTradeCheck.execute({ asset: "btc" });
  assert.deepEqual([r.ok, r.code], [false, "OVER_CAP"]);
});
