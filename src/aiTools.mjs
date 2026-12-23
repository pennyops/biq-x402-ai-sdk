// Vercel AI SDK tools backed by the paid Blockchain IQ x402 API.
// Pass the returned object as `tools` to generateText/streamText. Each tool call pays in USDC on Base.
import { tool } from "ai";
import { z } from "zod";
import { createBiqClient, BiqError } from "./client.mjs";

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
  };
}
