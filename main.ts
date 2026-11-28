// Pump.fun Sharpe Sprint — Cleanest Paper Bot Wins.
//
// Entrypoint: the grader runs `node /bot/main.ts` on Node 22. The strategy lives
// in strategy.ts (a pacemaker built for hourly Sharpe: small capped exposure,
// fast mechanical exits, an hourly realised-profit target, a flat book at each
// hourly mark, and a probe sleeve that keeps the 20-mint round-trip bar on pace).
// The SDK shim is vendored beside it in vendor/makefun-bot.ts, a byte-identical
// copy of the kit's sdk/ts/makefun-bot.ts, so the entry runs with no install and
// no network, exactly as the competition requires.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
