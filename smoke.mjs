// Live check: runs the marketBrief tool directly (no LLM needed) and pays $0.01 USDC on Base.
// Usage: BIQ_PRIVATE_KEY=0x... node smoke.mjs
import { biqTools } from "./src/aiTools.mjs";
import { loadPrivateKey } from "./src/client.mjs";
const tools = biqTools({ privateKey: loadPrivateKey(), maxUsdcPerCall: 0.02 });
const r = await tools.marketBrief.execute({});
if (!r.ok) { console.error("FAILED", r.code, r.error); process.exit(1); }
const coins = (r.data.coins || []).map((c) => `${c.symbol.toUpperCase()} $${Number(c.price).toFixed(2)} (${Number(c.change24h).toFixed(2)}% 24h)`);
console.log(coins.join(" | "));
console.log("paid tx:", r.paidTx, r.paidTx ? `https://basescan.org/tx/${r.paidTx}` : "");
