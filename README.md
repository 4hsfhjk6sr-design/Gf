# Solana Auto-Trading Wallet

A self-hosted CLI bot that holds a Solana wallet in an encrypted local keystore
and automatically swaps between SOL and a target token via the
[Jupiter](https://jup.ag) aggregator, using a simple momentum/threshold
strategy.

**Read the "Risks" section below before funding this wallet.**

## How it works

- **Wallet**: a keypair generated (or imported) locally and stored encrypted
  on disk (`wallet.keystore.json`, AES-256-GCM with a scrypt-derived key from
  your passphrase). The private key only ever exists decrypted in memory,
  for the duration of a signing operation.
- **Strategy**: tracks the target token's price in SOL over a rolling window.
  If it rises by `BUY_THRESHOLD_PCT` within `STRATEGY_WINDOW_SECONDS`, the bot
  buys. Once holding a position, it sells on either `STOP_LOSS_PCT` or
  `TAKE_PROFIT_PCT` relative to the entry price. This is a basic breakout
  strategy, not a sophisticated one — treat it as a starting point.
- **Execution**: swaps are quoted and built via Jupiter's public swap API,
  signed locally, and submitted to your configured RPC.
- **Risk manager**: independent of the strategy, every buy is checked against
  a max trade size, a rolling 24h spend cap (circuit breaker), a minimum SOL
  reserve (for fees), and a cooldown between trades.

## Setup

```bash
npm install
cp .env.example .env
# edit .env: set TARGET_MINT to the token you want to trade, tune risk limits
```

### Create a wallet

```bash
npm run wallet:create
```

This generates a new keypair and writes an encrypted keystore file. **Back up
`wallet.keystore.json` and your passphrase.** If you lose either, funds are
unrecoverable. Never commit this file — it's already in `.gitignore`.

To use an existing wallet instead: `npm run wallet:import` (paste a base58
private key).

### Fund it

Send SOL to the address printed by `wallet:create`/`wallet:import`, or check
it later with:

```bash
npm run wallet:balance
```

### Run it — dry-run first

```bash
npm run trade:start
```

By default the engine runs in **dry-run mode**: it polls real prices and logs
what it *would* trade, but never signs or submits a transaction. Watch
`logs/trades.log` and `logs/engine.log` and confirm the behavior matches your
expectations before going live.

### Go live

```bash
npm run trade:start -- --live
```

This requires typing a literal confirmation phrase and your keystore
passphrase before it starts submitting real transactions.

## Configuration reference

All configuration is via `.env` (see `.env.example` for defaults and
comments):

| Variable | Purpose |
|---|---|
| `SOLANA_RPC_URL` | RPC endpoint. Public mainnet RPC is rate-limited; use a paid provider for real use. |
| `KEYSTORE_PATH` | Path to the encrypted wallet file. |
| `TARGET_MINT` | Mint address of the token to trade against SOL. |
| `STRATEGY_WINDOW_SECONDS` / `BUY_THRESHOLD_PCT` | Momentum window and trigger. |
| `STOP_LOSS_PCT` / `TAKE_PROFIT_PCT` | Exit conditions relative to entry price. |
| `TRADE_COOLDOWN_SECONDS` | Minimum time between trades. |
| `MAX_TRADE_SOL` | Max SOL spent on a single buy. |
| `MAX_DAILY_SPEND_SOL` | Rolling 24h spend cap — the circuit breaker. |
| `MAX_SLIPPAGE_BPS` | Max slippage tolerated on a swap. |
| `MIN_SOL_RESERVE` | SOL the bot will never spend, to cover fees. |

## Risks

This is trading software that can lose real money. In particular:

- **This strategy is a simple example**, not a proven money-making system.
  Momentum/breakout strategies can and do lose money, especially with fees
  and slippage on every round trip.
- **Smart-contract and liquidity risk**: Jupiter routes through third-party
  DEX pools; low-liquidity or malicious tokens (honeypots, fee-on-transfer
  tokens, rug pulls) can cause failed sells or total loss.
- **Software risk**: bugs in this code, RPC downtime/lag, or a bad price
  sample can trigger unintended trades. The risk manager limits are enforced
  by this program only — they are not on-chain guarantees.
- **Key custody**: if your machine is compromised, the passphrase and
  keystore together are enough to steal funds. Only fund this wallet with
  what you can afford to lose, and keep the bulk of any holdings elsewhere.
- **No investment advice**: this project is provided as-is, for educational
  and experimentation purposes.

Start with a small `MAX_TRADE_SOL`/`MAX_DAILY_SPEND_SOL`, run in dry-run mode
first, and only fund the wallet with an amount you're fully prepared to lose.

## Project layout

```
src/
  config.ts            env/config loading + validation
  wallet/
    keystore.ts         encrypted key storage
    wallet.ts            Connection + balance helpers
  trading/
    priceFeed.ts          Jupiter quote-based price sampling
    strategy.ts            momentum/threshold signal logic
    riskManager.ts           hard trade limits + circuit breaker
    executor.ts               Jupiter swap execution
    engine.ts                  main poll/decide/execute loop
  utils/logger.ts       file + console logging
  cli/index.ts          command-line interface
```
