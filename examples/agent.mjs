// Full agent loop: the model decides which paid Blockchain IQ tools to call.
// Needs BIQ_PRIVATE_KEY (Base wallet with USDC) and a model provider key (e.g. AI_GATEWAY_API_KEY).
import { generateText, stepCountIs } from "ai";
import { biqTools } from "../src/aiTools.mjs";
import { loadPrivateKey, createBiqClient } from "../src/client.mjs";

const client = createBiqClient({ privateKey: loadPrivateKey(), maxUsdcPerCall: 0.05 });
let text;
try {
({ text } = await generateText({
  model: process.env.BIQ_MODEL || "openai/gpt-4.1-mini",
  tools: biqTools({ client }),
  stopWhen: stepCountIs(4),
  prompt: process.argv[2] || "Check the market brief and the event calendar. Is there event risk for BTC in the next 48 hours?",
}));
} catch (e) {
  console.error("Agent run failed:", e.name, "-", String(e.message).split("\n")[0]);
  console.error("Needs a model provider key (e.g. AI_GATEWAY_API_KEY). The tools themselves work without one: npm run smoke.");
  process.exit(1);
}
console.log(text);
console.log("payments:", client.receipts());
