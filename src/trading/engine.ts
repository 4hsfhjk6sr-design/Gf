import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import type { Config } from "../config.js";
import type { Wallet } from "../wallet/wallet.js";
import type { Logger } from "../utils/logger.js";
import { getPrice } from "./priceFeed.js";
import { MomentumStrategy, type PositionState } from "./strategy.js";
import { RiskManager } from "./riskManager.js";
import { executeSwap } from "./executor.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class TradingEngine {
  private readonly config: Config;
  private readonly wallet: Wallet;
  private readonly logger: Logger;
  private readonly dryRun: boolean;
  private readonly strategy: MomentumStrategy;
  private readonly riskManager: RiskManager;
  private position: PositionState = { open: false, entryPrice: 0, entryTs: 0 };
  private running = false;

  constructor(config: Config, wallet: Wallet, logger: Logger, dryRun: boolean) {
    this.config = config;
    this.wallet = wallet;
    this.logger = logger;
    this.dryRun = dryRun;
    this.strategy = new MomentumStrategy(config);
    this.riskManager = new RiskManager(config);
  }

  stop(): void {
    this.running = false;
  }

  async start(): Promise<void> {
    this.running = true;
    this.logger.info("Trading engine started", {
      dryRun: this.dryRun,
      solMint: this.config.solMint,
      targetMint: this.config.targetMint,
      maxTradeSol: this.config.maxTradeSol,
      maxDailySpendSol: this.config.maxDailySpendSol,
    });

    while (this.running) {
      try {
        await this.tick();
      } catch (err) {
        this.logger.error("Tick failed", { error: (err as Error).message });
      }
      await sleep(this.config.pollIntervalSeconds * 1000);
    }

    this.logger.info("Trading engine stopped");
  }

  private async tick(): Promise<void> {
    const price = await getPrice(this.config);
    const signal = this.strategy.evaluate(price, this.position);
    this.logger.info("Price tick", { price, signal, positionOpen: this.position.open });

    if (signal === "BUY" && !this.position.open) {
      await this.handleBuy(price);
    } else if (signal === "SELL" && this.position.open) {
      await this.handleSell(price);
    }
  }

  private async handleBuy(price: number): Promise<void> {
    const amountSol = this.config.maxTradeSol;
    const balance = await this.wallet.getSolBalance();
    const check = this.riskManager.checkBuy(amountSol, balance);

    if (!check.allowed) {
      this.logger.warn("Buy signal blocked by risk manager", { reason: check.reason });
      return;
    }

    if (this.dryRun) {
      this.logger.trade({ action: "BUY", dryRun: true, price, amountSol });
      this.position = { open: true, entryPrice: price, entryTs: Date.now() };
      this.riskManager.recordTrade(amountSol);
      return;
    }

    try {
      const result = await executeSwap(
        this.config,
        this.wallet,
        this.config.solMint,
        this.config.targetMint,
        Math.floor(amountSol * LAMPORTS_PER_SOL),
      );
      this.logger.trade({ action: "BUY", dryRun: false, price, amountSol, ...result });
      this.position = { open: true, entryPrice: price, entryTs: Date.now() };
      this.riskManager.recordTrade(amountSol);
    } catch (err) {
      this.logger.error("Buy execution failed", { error: (err as Error).message });
    }
  }

  private async handleSell(price: number): Promise<void> {
    const check = this.riskManager.checkSell();
    if (!check.allowed) {
      this.logger.warn("Sell signal blocked by risk manager", { reason: check.reason });
      return;
    }

    if (this.dryRun) {
      this.logger.trade({ action: "SELL", dryRun: true, price, entryPrice: this.position.entryPrice });
      this.position = { open: false, entryPrice: 0, entryTs: 0 };
      this.riskManager.recordTrade(0);
      return;
    }

    try {
      const targetBalance = await this.wallet.getTokenBalance(new PublicKey(this.config.targetMint));
      if (targetBalance <= 0) {
        this.logger.warn("Sell signal but no target token balance found; resetting position state");
        this.position = { open: false, entryPrice: 0, entryTs: 0 };
        return;
      }
      const result = await executeSwap(
        this.config,
        this.wallet,
        this.config.targetMint,
        this.config.solMint,
        targetBalance,
      );
      this.logger.trade({ action: "SELL", dryRun: false, price, entryPrice: this.position.entryPrice, ...result });
      this.position = { open: false, entryPrice: 0, entryTs: 0 };
      this.riskManager.recordTrade(0);
    } catch (err) {
      this.logger.error("Sell execution failed", { error: (err as Error).message });
    }
  }
}
