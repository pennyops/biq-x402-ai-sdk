import { test } from "node:test";
import assert from "node:assert/strict";
import { makeSelector, loadPrivateKey, createBiqClient, BiqError } from "../src/client.mjs";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const opt = (amount, network = "eip155:8453", asset = USDC) => ({ scheme: "exact", network, amount, asset, payTo: "0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e" });

test("selector picks Base USDC under the cap", () => {
  const sel = makeSelector(50000);
  assert.equal(sel(2, [opt("10000", "eip155:137"), opt("10000")]).network, "eip155:8453");
});

test("selector refuses a price over the cap", () => {
  assert.throws(() => makeSelector(10000)(2, [opt("250000")]), (e) => e instanceof BiqError && e.code === "OVER_CAP");
});

test("selector refuses when Base USDC is not offered", () => {
  assert.throws(() => makeSelector(10000)(2, [opt("10000", "solana:x", "EPj")]), (e) => e.code === "NO_BASE_USDC");
});

test("loadPrivateKey validates input", () => {
  assert.throws(() => loadPrivateKey({}), (e) => e.code === "NO_KEY");
  assert.throws(() => loadPrivateKey({ BIQ_PRIVATE_KEY: "abc" }), (e) => e.code === "BAD_KEY");
  assert.match(loadPrivateKey({ BIQ_PRIVATE_KEY: "11".repeat(32) }), /^0x1{64}$/);
});

test("free sample call needs no key and parses JSON", async () => {
  const fake = async () => new Response(JSON.stringify({ ok: 1 }), { status: 200 });
  const c = createBiqClient({ fetchImpl: fake });
  assert.deepEqual((await c.sample()).data, { ok: 1 });
});

test("paid call without a key fails clearly", async () => {
  const c = createBiqClient({ fetchImpl: async () => new Response("{}") });
  await assert.rejects(c.brief(), (e) => e.code === "NO_KEY");
});

test("503 is reported as not charged", async () => {
  const c = createBiqClient({ fetchImpl: async () => new Response("{}", { status: 503 }) });
  await assert.rejects(c.sample(), (e) => e.code === "UNAVAILABLE");
});

test("network errors are wrapped", async () => {
  const c = createBiqClient({ fetchImpl: async () => { throw new Error("ECONNRESET"); } });
  await assert.rejects(c.sample(), (e) => e.code === "NETWORK");
});

test("end-to-end: a 402 quoting over the cap surfaces as OVER_CAP and nothing is signed", async () => {
  const req = { x402Version: 2, resource: { url: "x" }, accepts: [{ ...opt("500000"), maxTimeoutSeconds: 60, extra: { name: "USD Coin", version: "2" } }] };
  const hdr = Buffer.from(JSON.stringify(req)).toString("base64");
  let calls = 0;
  const fake = async () => { calls++; return new Response(JSON.stringify(req), { status: 402, headers: { "PAYMENT-REQUIRED": hdr } }); };
  const c = createBiqClient({ privateKey: "0x" + "11".repeat(32), maxUsdcPerCall: 0.05, fetchImpl: fake });
  await assert.rejects(c.macro(), (e) => e.code === "OVER_CAP");
  assert.equal(calls, 1);
});

test("session budget refuses a quote past maxUsdcTotal (OVER_BUDGET) and allows one within it", () => {
  let left = 15000n, seen = null;
  const sel = makeSelector(50000, { remaining: () => left, onQuote: (a) => { seen = a; } });
  assert.equal(sel(2, [opt("10000")]).amount, "10000");
  assert.equal(seen, "10000");
  left = 5000n;
  assert.throws(() => sel(2, [opt("10000")]), (e) => e instanceof BiqError && e.code === "OVER_BUDGET");
});

test("client starts with nothing spent", () => {
  const c = createBiqClient({ fetchImpl: async () => new Response("{}"), maxUsdcTotal: 0.5 });
  assert.equal(c.spentUsdc(), 0);
});

test("allowPayTo refuses an unknown seller (PAYTO_NOT_ALLOWED) and accepts a listed one, case-insensitive", () => {
  const good = makeSelector(50000, null, ["0x617da9383fba67e86137bc4924b8b7e400fb7c9e"]);
  assert.equal(good(2, [opt("10000")]).amount, "10000");
  const bad = makeSelector(50000, null, ["0x000000000000000000000000000000000000dEaD"]);
  assert.throws(() => bad(2, [opt("10000")]), (e) => e instanceof BiqError && e.code === "PAYTO_NOT_ALLOWED");
});
