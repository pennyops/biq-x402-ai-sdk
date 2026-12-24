# biq-x402-ai-sdk

[![test](https://github.com/pennyops/biq-x402-ai-sdk/actions/workflows/test.yml/badge.svg)](https://github.com/pennyops/biq-x402-ai-sdk/actions/workflows/test.yml)

Vercel AI SDK tools that pay for live market data from the [Blockchain IQ x402 API](https://www.blockchainiq.co/api/x402/v1), one USDC micro-payment per call on Base. No API key or account: the agent's wallet pays when it calls a tool.

| Tool | Endpoint | Price |
|---|---|---|
| `marketBrief` | `/brief`: BTC, ETH, SOL, XRP prices and 24h/7d/30d moves, events in the next 48h, risk flags | $0.01 |
| `eventCalendar` | `/calendar`: market-moving events for the next 90 days | $0.03 |
| `macroIndicators` | `/macro`: US growth, inflation, jobs, rates, oil, gold, silver | $0.05 |
| `preTradeCheck` | `/brief` (+ `/calendar` if `horizonHours` > 48): a **CLEAR / REDUCE SIZE / WAIT** verdict with reasons before a trade | $0.01 / $0.04 |

### preTradeCheck: look before the agent trades

Give a trading agent this tool and tell it to call it before any order. It takes `{ asset, horizonHours }` and returns WAIT if a high-importance event (FOMC, CPI, GDP, ECB/BoJ, large unlock) is within 12 hours or was released in the last hour, REDUCE SIZE if one falls inside the holding horizon or the asset moved 8%+ in 24h, and CLEAR otherwise. Every reason is listed, with event times in ET and hours away. The rules are a pure, unit-tested function (`src/verdict.mjs`, including EST/EDT handling), so the model gets a deterministic answer instead of improvising one. A live run (ETH, 72h, 2026-12-23) returned WAIT because US GDP and PCE had been released 0.7h earlier, paid in Base txs `0xd424fc99...83ab` (/brief) and `0x2bd2d66f...d224` (/calendar).

## What it does about money

- **Spend cap per call.** `maxUsdcPerCall` (default $0.05). If the server ever quotes more, the client refuses before signing anything (`OVER_CAP`).
- **Session budget.** `maxUsdcTotal` (default $1.00) caps what one client may spend in total. A quote that would push the session past it is refused before signing (`OVER_BUDGET`), so an agent stuck in a tool-calling loop can't drain the wallet. `client.spentUsdc()` reports settled spend. Live check (2026-12-23, `maxUsdcTotal: 0.015`): the first `/brief` paid $0.01 (Base tx `0x46cb5bfa...18ee`), the second was refused with `OVER_BUDGET` and nothing was signed.
- **Seller allowlist (opt-in).** `allowPayTo: ["0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e"]` (Blockchain IQ's payout wallet) refuses a quote whose `payTo` is anything else (`PAYTO_NOT_ALLOWED`), before signing.
- **Base USDC only.** The payment selector accepts only USDC (`0x8335...2913`) on Base (`eip155:8453`) and ignores any other option.
- **Receipts.** Every paid result carries the settlement tx hash (`paidTx`), and `client.receipts()` lists all payments made in the session.
- **Failures never crash the agent loop.** Tools return `{ ok: false, code, error }` with one of `NO_KEY`, `BAD_KEY`, `OVER_CAP`, `OVER_BUDGET`, `PAYTO_NOT_ALLOWED`, `NO_BASE_USDC`, `PAYMENT_REJECTED`, `UNAVAILABLE` (a 503, not charged), `NETWORK`, `HTTP`, so the model can explain what went wrong or choose another step.
- **No secrets in the repo.** The key comes only from the `BIQ_PRIVATE_KEY` environment variable.

Payments use the official x402 client packages (`@x402/fetch` and `@x402/evm`): an EIP-3009 USDC authorization that the facilitator settles, so the wallet needs USDC but no ETH for gas.

## Quick start

Requires Node 20+ and a Base wallet holding a little USDC (about $0.10 is plenty). Use a dedicated hot wallet.

```bash
git clone https://github.com/pennyops/biq-x402-ai-sdk
cd biq-x402-ai-sdk
npm install
npm test                                  # offline unit tests, no wallet, no payment
npm run demo                              # free: checks each endpoint's live 402 quote against the cap, plus an example verdict
BIQ_PRIVATE_KEY=0xYOUR_KEY npm run smoke   # one real paid call ($0.01)
```

Example `npm run smoke` output:

```
BTC $47217.97 (4.11% 24h) | ETH $1517.29 (3.53% 24h) | SOL $59.07 (2.95% 24h) | XRP $0.77 (3.24% 24h)
paid tx: 0x6a61ceb5fdd40c5a01762cb147a1dc0b8569d88e031cbee603e3d0846ead0f08 https://basescan.org/tx/0x6a61ceb5fdd40c5a01762cb147a1dc0b8569d88e031cbee603e3d0846ead0f08
```

## Use in an agent

```js
import { generateText, stepCountIs } from "ai";
import { biqTools } from "./src/aiTools.mjs";
import { loadPrivateKey } from "./src/client.mjs";

const { text } = await generateText({
  model: "openai/gpt-4.1-mini", // any AI SDK model
  tools: biqTools({ privateKey: loadPrivateKey(), maxUsdcPerCall: 0.05, maxUsdcTotal: 0.50 }),
  stopWhen: stepCountIs(4),
  prompt: "Check the market brief and the event calendar. Is there event risk for BTC in the next 48 hours?",
});
console.log(text);
```

`examples/agent.mjs` runs exactly this. It needs a model provider key (for example `AI_GATEWAY_API_KEY`) as well as `BIQ_PRIVATE_KEY`. The tools also work without any LLM: `await biqTools(opts).marketBrief.execute({})`.

## Files

- `src/client.mjs`: x402 client with the Base USDC selector, spend cap, error codes and receipts
- `src/aiTools.mjs`: the four AI SDK tools
- `src/verdict.mjs`: pre-trade verdict rules (pure function, no network)
- `test/`: unit tests (`node --test`), offline with mocked fetch and client
- `smoke.mjs`: live paid call
- `examples/agent.mjs`: a full `generateText` agent loop

## License

MIT
