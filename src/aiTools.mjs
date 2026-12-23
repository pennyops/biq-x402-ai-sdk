// Vercel AI SDK tools backed by the paid Blockchain IQ x402 API.
// Pass the returned object as `tools` to generateText/streamText. Each tool call pays in USDC on Base.
import { tool } from "ai";
import { z } from "zod";
import { createBiqClient, BiqError } from "./client.mjs";
import { verdict } from "./verdict.mjs";

function wrap(fn) {
  return async () => {
    try {
      const { data, payment } = await fn();
      return { ok: true, data: data?.data ?? data, paidTx: payment?.transaction ?? null };
    } catch (e) {
      // Give the model a readable failure instead of crashing the agent loop.
      if (e instanceof BiqError) return { ok: false, error: e.message, code: e.code };
      return { ok: false, error: String(e?.message || e), code: "UNKNOWN" };
    }
  };
}

export function biqTools(opts = {}) {
  const c = opts.client || createBiqClient(opts);
  return {
    marketBrief: tool({
      description: "Current crypto market brief ($0.01): BTC, ETH, SOL, XRP prices with 24h/7d/30d moves, events in the next 48h, and risk flags. Call first in a trading or research loop.",
      inputSchema: z.object({}),
      execute: wrap(() => c.brief()),
    }),
    macroIndicators: tool({
      description: "US macro indicators ($0.05): growth, inflation, employment, interest rates, plus oil, gold and silver.",
      inputSchema: z.object({}),
      execute: wrap(() => c.macro()),
    }),
    eventCalendar: tool({
      description: "Market-moving events for the next 90 days ($0.03): US data releases, FOMC/ECB/BoJ decisions, Treasury auctions, crypto milestones.",
      inputSchema: z.object({}),
      execute: wrap(() => c.calendar()),
    }),
    preTradeCheck: tool({
      description: "Guard rail before placing or sizing a BTC/ETH/SOL/XRP trade ($0.01, or $0.04 when horizonHours > 48). Returns verdict CLEAR, REDUCE SIZE or WAIT with reasons: high-importance events (FOMC, CPI, GDP...) within 12h or inside the holding horizon, 24h moves of 8%+, and risk flags. Call before any trade action; on WAIT, ask the user to confirm again.",
      inputSchema: z.object({
        asset: z.enum(["btc", "eth", "sol", "xrp"]).describe("asset to trade"),
        horizonHours: z.number().min(1).max(2160).default(24).describe("how long the position will be held, in hours"),
      }),
      execute: async ({ asset, horizonHours = 24 }) => {
        try {
          const b = await c.brief();
          const paidTx = [b.payment?.transaction ?? null];
          let calendar = null;
          if (horizonHours > 48) {
            const cal = await c.calendar();
            calendar = cal.data?.data ?? cal.data;
            paidTx.push(cal.payment?.transaction ?? null);
          }
          return { ok: true, ...verdict({ brief: b.data?.data ?? b.data, calendar, asset, horizonHours }), paidTx };
        } catch (e) {
          if (e instanceof BiqError) return { ok: false, error: e.message, code: e.code };
          return { ok: false, error: String(e?.message || e), code: "UNKNOWN" };
        }
      },
    }),
  };
}
