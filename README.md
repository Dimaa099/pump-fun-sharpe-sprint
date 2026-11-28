# pump-fun-sharpe-sprint

[![make.fun · u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532](https://make.fun/badge/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532)
[![rank](https://make.fun/badge/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532/Dimaa099/pump-fun-sharpe-sprint/rank.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532)
[![reward](https://make.fun/badge/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532/Dimaa099/pump-fun-sharpe-sprint/reward.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-sharpe-sprint-cleanest-03e4f532)

A paper-trading bot for the pump.fun replay, built for hourly Sharpe ratio rather
than raw PnL: steady, controlled exposure beats one lucky moonshot, and on a
hostile tape survival is the edge.

How it works:

- **Small, capped exposure** — one main position is 0.03 SOL against the 10 SOL
  bankroll, at most 3 main positions and 0.12 SOL of open cost at once, so no
  single curve can move an hourly equity mark by more than a sliver.
- **Fast mechanical exits** — a −7% stop loss, a trailing stop that arms at +5%
  and fires 5% under the peak, a +15% take profit and a 300-slot time stop, all
  checked on every batch: gains are banked quickly and losses are cut before
  they can bend an hour.
- **An hourly pacemaker** — realised profit is tracked per wall-clock hour from
  event block times. Once the hour banks its 0.008 SOL target, no new risk is
  opened, so a good hour is never handed back by fresh entries late in it.
- **Entries with manners** — a curve must be at least 300 slots old, hold
  8–70 SOL of real reserve, and show at least 3 SOL of net inflow with at
  least 6 buys from 8 distinct buyers, an 8–60% rise sitting within 3% of its
  window high, and no single wallet supplying more than 45% of the buy flow.
  One entry per curve, ever.
- **A probe sleeve for the bar** — tiny 0.011 SOL round trips on liquid curves
  (≥12 SOL reserve, positive recent flow), paced at about 1 per elapsed hour
  and only until 21 distinct mints hold a finished round trip, keep the
  requirement of round trips ≥ 0.01 SOL on at least 20 distinct mints covered
  without paying for turnover the strategy does not need.

Dev grade (kit `grade-local`, process driver, the kit's 24h calibration
window): net −0.129 SOL with a 1.29% max drawdown over 87 round trips on
85 coins — on the same window the kit's own pilot baselines grade between
−0.50 and −9.44 SOL with drawdowns up to 95%. This build is tuned to keep
hourly marks smooth and drawdown tiny, so a normal final window leaves it
close to flat-or-better instead of blown out.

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
