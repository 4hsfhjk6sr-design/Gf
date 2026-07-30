import "dotenv/config";

function num(name: string, fallback?: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") {
    if (fallback === undefined) {
      throw new Error(`Missing required env var: ${name}`);
    }
    return fallback;
  }
  const value = Number(raw);
  if (Number.isNaN(value)) {
    throw new Error(`Env var ${name} must be a number, got: ${raw}`);
  }
  return value;
}

function str(name: string, fallback?: string): string {
  const raw = process.env[name];
  if (raw === undefined || raw === "") {
    if (fallback === undefined) {
      throw new Error(`Missing required env var: ${name}`);
    }
    return fallback;
  }
  return raw;
}

export interface Config {
  rpcUrl: string;
  keystorePath: string;
  jupiterQuoteApi: string;
  solMint: string;
  targetMint: string;
  strategyWindowSeconds: number;
  buyThresholdPct: number;
  stopLossPct: number;
  takeProfitPct: number;
  tradeCooldownSeconds: number;
  pollIntervalSeconds: number;
  maxTradeSol: number;
  maxDailySpendSol: number;
  maxSlippageBps: number;
  minSolReserve: number;
  logDir: string;
}

export function loadConfig(): Config {
  const config: Config = {
    rpcUrl: str("SOLANA_RPC_URL", "https://api.mainnet-beta.solana.com"),
    keystorePath: str("KEYSTORE_PATH", "./wallet.keystore.json"),
    jupiterQuoteApi: str("JUPITER_QUOTE_API", "https://quote-api.jup.ag/v6"),
    solMint: str("SOL_MINT", "So11111111111111111111111111111111111111112"),
    targetMint: str("TARGET_MINT", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
    strategyWindowSeconds: num("STRATEGY_WINDOW_SECONDS", 300),
    buyThresholdPct: num("BUY_THRESHOLD_PCT", 2),
    stopLossPct: num("STOP_LOSS_PCT", 3),
    takeProfitPct: num("TAKE_PROFIT_PCT", 5),
    tradeCooldownSeconds: num("TRADE_COOLDOWN_SECONDS", 60),
    pollIntervalSeconds: num("POLL_INTERVAL_SECONDS", 15),
    maxTradeSol: num("MAX_TRADE_SOL", 0.05),
    maxDailySpendSol: num("MAX_DAILY_SPEND_SOL", 0.2),
    maxSlippageBps: num("MAX_SLIPPAGE_BPS", 100),
    minSolReserve: num("MIN_SOL_RESERVE", 0.02),
    logDir: str("LOG_DIR", "./logs"),
  };

  if (config.maxTradeSol <= 0) throw new Error("MAX_TRADE_SOL must be > 0");
  if (config.maxDailySpendSol < config.maxTradeSol) {
    throw new Error("MAX_DAILY_SPEND_SOL must be >= MAX_TRADE_SOL");
  }
  if (config.maxSlippageBps <= 0 || config.maxSlippageBps > 5000) {
    throw new Error("MAX_SLIPPAGE_BPS must be between 1 and 5000");
  }
  if (config.stopLossPct <= 0 || config.takeProfitPct <= 0) {
    throw new Error("STOP_LOSS_PCT and TAKE_PROFIT_PCT must be > 0");
  }

  return config;
}
