import type { Config } from "../config.js";

// Reference amount of SOL, in lamports, used to sample a quote. Only the
// resulting ratio matters for tracking % price change over time, so the
// exact probe size doesn't need to be economically meaningful.
const PROBE_LAMPORTS = 1_000_000_000; // 1 SOL

interface JupiterQuoteResponse {
  inAmount: string;
  outAmount: string;
}

export async function fetchQuote(
  config: Config,
  inputMint: string,
  outputMint: string,
  amount: number,
): Promise<JupiterQuoteResponse> {
  const url = new URL(`${config.jupiterQuoteApi}/quote`);
  url.searchParams.set("inputMint", inputMint);
  url.searchParams.set("outputMint", outputMint);
  url.searchParams.set("amount", String(Math.floor(amount)));
  url.searchParams.set("slippageBps", String(config.maxSlippageBps));

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`Jupiter quote request failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as JupiterQuoteResponse;
}

// Returns a proxy for the target token's price, denominated in SOL:
// lamports spent / raw target units received for a fixed SOL probe amount.
// If the target token appreciates against SOL, you receive less of it per
// SOL spent, so this value rises - i.e. it moves in the same direction as
// the target's real price. Not decimal-adjusted into a human SOL price, but
// consistent across calls, which is all the momentum strategy needs.
export async function getPrice(config: Config): Promise<number> {
  const quote = await fetchQuote(config, config.solMint, config.targetMint, PROBE_LAMPORTS);
  const inAmount = Number(quote.inAmount);
  const outAmount = Number(quote.outAmount);
  if (outAmount <= 0) throw new Error("Invalid quote: outAmount is zero");
  return inAmount / outAmount;
}
