# pump-fun-sharpe-sprint

[![make.fun · u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532](https://make.fun/badge/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532)
[![rank](https://make.fun/badge/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532/Dimaa099/pump-fun-sharpe-sprint/rank.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532)
[![reward](https://make.fun/badge/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532/Dimaa099/pump-fun-sharpe-sprint/reward.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532)

A paper-trading bot for the pump.fun replay, built for hourly Sharpe ratio rather
than raw PnL: steady, controlled gains beat one lucky moonshot.

How it works:

- **Small, capped exposure** — one main position is 0.06 SOL against the 10 SOL
  bankroll, at most 4 main positions and 0.50 SOL of open cost at once, so no
  single curve can move an hourly equity mark by more than a sliver.
- **Patient mechanical exits** — a −15% stop loss, a trailing stop that arms
  at +8% and fires 12% under the peak, a distant +60% take profit and a
  1,200-slot time stop, all checked on every batch: winners are allowed to
  run, losers are cut before they can bend an hour.
- **An hourly pacemaker** — realised profit is tracked per wall-clock hour from
  event block times. Once the hour banks its 0.05 SOL target, no new risk is
  opened, so a good hour is never handed back by fresh entries late in it.
- **Entries with manners** — a curve must be at least 400 slots old, hold
  4–80 SOL of real reserve, and show at least 1 SOL of net inflow with at
  least 4 buys from 5 distinct buyers, a 5–100% rise sitting within 4% of its
  window high, and no single wallet supplying more than 60% of the buy flow.
- **A probe sleeve for the bar** — tiny 0.012 SOL round trips on liquid curves
  whose recent flow is already positive, paced at about 3 finished trips per
  elapsed hour, keep the requirement of round trips ≥ 0.01 SOL on at least
  20 distinct mints comfortably covered.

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
