import type { Config } from "../config.js";

export type Signal = "BUY" | "SELL" | "HOLD";

interface PricePoint {
  ts: number; // epoch ms
  price: number;
}

export interface PositionState {
  open: boolean;
  entryPrice: number;
  entryTs: number;
}

export class MomentumStrategy {
  private readonly windowMs: number;
  private readonly buyThresholdPct: number;
  private readonly stopLossPct: number;
  private readonly takeProfitPct: number;
  private history: PricePoint[] = [];

  constructor(config: Config) {
    this.windowMs = config.strategyWindowSeconds * 1000;
    this.buyThresholdPct = config.buyThresholdPct;
    this.stopLossPct = config.stopLossPct;
    this.takeProfitPct = config.takeProfitPct;
  }

  private pruneHistory(now: number): void {
    const cutoff = now - this.windowMs;
    this.history = this.history.filter((p) => p.ts >= cutoff);
  }

  // Feeds a new price sample and returns a trading signal given the current
  // position state. Caller owns position state and executes the trade.
  evaluate(price: number, position: PositionState, now: number = Date.now()): Signal {
    this.history.push({ ts: now, price });
    this.pruneHistory(now);

    if (position.open) {
      const changeFromEntryPct = ((price - position.entryPrice) / position.entryPrice) * 100;
      if (changeFromEntryPct <= -this.stopLossPct) return "SELL";
      if (changeFromEntryPct >= this.takeProfitPct) return "SELL";
      return "HOLD";
    }

    if (this.history.length < 2) return "HOLD";
    const oldest = this.history[0];
    const windowChangePct = ((price - oldest.price) / oldest.price) * 100;
    if (windowChangePct >= this.buyThresholdPct) return "BUY";
    return "HOLD";
  }
}
