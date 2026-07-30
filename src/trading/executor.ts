import { VersionedTransaction } from "@solana/web3.js";
import type { Config } from "../config.js";
import type { Wallet } from "../wallet/wallet.js";
import { fetchQuote } from "./priceFeed.js";

interface JupiterSwapResponse {
  swapTransaction: string; // base64-encoded transaction
}

export interface SwapResult {
  signature: string;
  inAmount: string;
  outAmount: string;
}

export async function executeSwap(
  config: Config,
  wallet: Wallet,
  inputMint: string,
  outputMint: string,
  amountRaw: number,
): Promise<SwapResult> {
  const quote = await fetchQuote(config, inputMint, outputMint, amountRaw);

  const swapRes = await fetch(`${config.jupiterQuoteApi}/swap`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey: wallet.publicKey.toBase58(),
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: "auto",
    }),
  });

  if (!swapRes.ok) {
    throw new Error(`Jupiter swap request failed: ${swapRes.status} ${await swapRes.text()}`);
  }

  const { swapTransaction } = (await swapRes.json()) as JupiterSwapResponse;
  const tx = VersionedTransaction.deserialize(Buffer.from(swapTransaction, "base64"));
  tx.sign([wallet.keypair]);

  const rawTx = tx.serialize();
  const signature = await wallet.connection.sendRawTransaction(rawTx, {
    skipPreflight: false,
    maxRetries: 3,
  });

  const latestBlockhash = await wallet.connection.getLatestBlockhash();
  const confirmation = await wallet.connection.confirmTransaction(
    { signature, ...latestBlockhash },
    "confirmed",
  );

  if (confirmation.value.err) {
    throw new Error(`Swap transaction failed on-chain: ${JSON.stringify(confirmation.value.err)}`);
  }

  return { signature, inAmount: quote.inAmount, outAmount: quote.outAmount };
}
