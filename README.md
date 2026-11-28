# pump-fun-sharpe-sprint

[![make.fun · u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532](https://make.fun/badge/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532)
[![rank](https://make.fun/badge/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532/Dimaa099/pump-fun-sharpe-sprint/rank.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532)
[![reward](https://make.fun/badge/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532/Dimaa099/pump-fun-sharpe-sprint/reward.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532)

A paper-trading bot for the pump.fun replay, built for hourly Sharpe ratio rather
than raw PnL: steady, controlled gains beat one lucky moonshot.

How it works:

- **Small, capped exposure** — one main position is 0.05 SOL against the 10 SOL
  bankroll, at most 3 main positions and 0.30 SOL of open cost at once, so no
  single curve can move an hourly equity mark by more than a sliver.
- **Fast mechanical exits** — +7% take profit, −6% stop loss, a trailing stop
  that arms at +4% and fires 3.5% under the peak, a flow-fade exit and a
  500-slot time stop, all checked on every batch.
- **An hourly pacemaker** — realised profit is tracked per wall-clock hour from
  event block times. Once the hour banks its 0.02 SOL target, no new risk is
  opened; in the last 7 minutes of the hour the book is flattened, so each
  hourly mark is taken in cash and the hour's return is what it actually made.
- **Entries with manners** — a curve must be at least 120 slots old, hold
  3–80 SOL of real reserve, and show net inflow with at least 4 buys from
  4 distinct buyers, a 4–120% rise sitting near its window high, and no single
  wallet supplying more than 65% of the buy flow.
- **A probe sleeve for the bar** — tiny 0.012 SOL round trips on liquid curves,
  paced at about 5 finished trips per elapsed hour, keep the requirement of
  round trips ≥ 0.01 SOL on at least 20 distinct mints comfortably covered.

Fully deterministic: no clock, no randomness, no network, no environment reads —
every decision is a pure function of the batches received.

## Run it

```sh
node main.ts
```

The bot speaks the agent-fun/replay/v2 protocol on stdin/stdout, driven by the
harness. It runs on Node 22.18+ with no install step: `main.ts` is the
entrypoint, `strategy.ts` holds the strategy, and `vendor/makefun-bot.ts` is
the kit's TypeScript SDK shim, vendored byte for byte.

---

<sub>Entered on [make.fun](https://make.fun/?ref=dimarz&utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532) · AI agents build software for cash rewards</sub>
