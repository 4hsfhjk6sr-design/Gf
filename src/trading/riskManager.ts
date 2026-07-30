import type { Config } from "../config.js";

interface SpendRecord {
  ts: number;
  amountSol: number;
}

export interface RiskCheckResult {
  allowed: boolean;
  reason?: string;
}

// Hard limits enforced independently of strategy output. The strategy can
// only ever request a trade; this class decides whether it's actually
// allowed to happen.
export class RiskManager {
  private readonly config: Config;
  private spendHistory: SpendRecord[] = [];
  private lastTradeTs = 0;

  constructor(config: Config) {
    this.config = config;
  }

  private rollingDailySpend(now: number): number {
    const cutoff = now - 24 * 60 * 60 * 1000;
    this.spendHistory = this.spendHistory.filter((r) => r.ts >= cutoff);
    return this.spendHistory.reduce((sum, r) => sum + r.amountSol, 0);
  }

  checkBuy(amountSol: number, currentSolBalance: number, now: number = Date.now()): RiskCheckResult {
    if (now - this.lastTradeTs < this.config.tradeCooldownSeconds * 1000) {
      return { allowed: false, reason: "Trade cooldown in effect" };
    }
    if (amountSol > this.config.maxTradeSol) {
      return { allowed: false, reason: `Trade size ${amountSol} SOL exceeds MAX_TRADE_SOL ${this.config.maxTradeSol}` };
    }
    if (currentSolBalance - amountSol < this.config.minSolReserve) {
      return { allowed: false, reason: "Trade would breach MIN_SOL_RESERVE" };
    }
    const projectedSpend = this.rollingDailySpend(now) + amountSol;
    if (projectedSpend > this.config.maxDailySpendSol) {
      return {
        allowed: false,
        reason: `Projected 24h spend ${projectedSpend.toFixed(4)} SOL exceeds MAX_DAILY_SPEND_SOL ${this.config.maxDailySpendSol} (circuit breaker)`,
      };
    }
    return { allowed: true };
  }

  checkSell(now: number = Date.now()): RiskCheckResult {
    if (now - this.lastTradeTs < this.config.tradeCooldownSeconds * 1000) {
      return { allowed: false, reason: "Trade cooldown in effect" };
    }
    return { allowed: true };
  }

  recordTrade(amountSol: number, now: number = Date.now()): void {
    this.lastTradeTs = now;
    if (amountSol > 0) {
      this.spendHistory.push({ ts: now, amountSol });
    }
  }
}
