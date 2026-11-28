// Clean Sharpe pacemaker strategy for the pump.fun paper replay.
//
// Why this shape: the score is the Sharpe ratio of HOURLY equity returns, not raw PnL.
// A bot that swings big inside one hour and banks everything in another posts a few
// huge hourly returns and a few ugly ones, and the ratio punishes exactly that spread.
// So this bot is built to make every hour look like every other hour:
//
//   1. Small, capped exposure. One position is a few hundredths of a SOL against a
//      10 SOL bankroll, and total open cost is capped far below the bankroll, so no
//      single curve can move an hourly mark by more than a sliver.
//   2. Fast, mechanical exits. Take profit, stop loss, a trailing stop and a time
//      stop are all checked on every batch, so gains are realised quickly and
//      losses never get time to grow teeth.
//   3. An hourly pacemaker. Realised profit is tracked per wall-clock hour (from
//      event block times, never the local clock). Once the hour has banked its
//      target, no new risk is opened, so a good hour is never handed back by
//      fresh entries late in the hour; open positions stay small enough that
//      their unrealised swing cannot dominate the hourly mark either.
//   4. Guardrail probes. The bar asks for round trips of at least 0.01 SOL on at
//      least 20 distinct mints. A paced probe sleeve opens tiny round trips on
//      liquid curves whenever the count of finished round trips lags the pace the
//      elapsed time implies, and closes them almost immediately.
//
// Determinism: no clock, no randomness, no environment reads. Every decision is a
// pure function of the batches received, in arrival order, over insertion-ordered
// maps, so the two graded executions agree byte for byte.

import type { Batch, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

export interface Params {
  /** Slots of trade tape kept per curve and used by the entry signal. */
  window: number;
  /** Net SOL inflow (buys minus sells) required over the window. */
  minNetSol: number;
  /** Buy trades required over the window. */
  minBuys: number;
  /** Distinct buyers required over the window. */
  minBuyers: number;
  /** Price rise over the window must sit inside [minPriceUp, maxPriceUp]. */
  minPriceUp: number;
  maxPriceUp: number;
  /** Current price must be at least this share of the window high. */
  nearHigh: number;
  /** One wallet may supply at most this share of the window's buy SOL. */
  maxBuyerShare: number;
  /** Real SOL reserve bounds for a main entry. */
  minReserveSol: number;
  maxReserveSol: number;
  /** Slots a curve must age before it can be entered. */
  minAgeSlots: number;
  /** SOL staked on one main position. */
  stakeSol: number;
  /** Smallest main buy worth sending. */
  minBuySol: number;
  /** Buy slippage tolerance (bps); sells always use 10000. */
  buySlipBps: number;
  /** Exit thresholds, as fractions of cost / peak value. */
  takeProfit: number;
  stopLoss: number;
  trailArm: number;
  trailDrop: number;
  /** Exit when net flow over the last fadeWindow slots drops under -fadeNetSol. */
  fadeWindow: number;
  fadeNetSol: number;
  /** Hard time stop for a main position, in slots. */
  maxHoldSlots: number;
  /** Slots to ignore a curve after leaving it. */
  cooldownSlots: number;
  /** Most main entries on one curve over the whole run. */
  maxEntriesPerCurve: number;
  /** Most main positions open at once. */
  maxMainOpen: number;
  /** Most SOL of open cost across main positions. */
  maxExposureSol: number;
  /** Realised SOL to bank per hour before the pacemaker stops opening risk. */
  hourlyTargetSol: number;
  /** Seconds before the hour ends when the book is flattened for the mark. */
  flattenLeadSecs: number;
  /** Probe sleeve: size, reserve floor, hold and exit band. */
  probeSol: number;
  probeMinReserveSol: number;
  probeMaxHoldSlots: number;
  probeTakeProfit: number;
  probeStopLoss: number;
  /** Round trips the probe sleeve aims to have finished per elapsed hour. */
  probesPerHour: number;
  /** Most probe positions open at once. */
  maxProbesOpen: number;
}

export const DEFAULT_PARAMS: Params = {
  window: 40,
  minNetSol: 3.0,
  minBuys: 6,
  minBuyers: 8,
  minPriceUp: 0.08,
  maxPriceUp: 0.6,
  nearHigh: 0.97,
  maxBuyerShare: 0.45,
  minReserveSol: 8,
  maxReserveSol: 70,
  minAgeSlots: 300,
  stakeSol: 0.03,
  minBuySol: 0.011,
  buySlipBps: 1200,
  takeProfit: 0.15,
  stopLoss: 0.07,
  trailArm: 0.05,
  trailDrop: 0.05,
  fadeWindow: 20,
  fadeNetSol: 1000,
  maxHoldSlots: 300,
  cooldownSlots: 250,
  maxEntriesPerCurve: 1,
  maxMainOpen: 3,
  maxExposureSol: 0.12,
  hourlyTargetSol: 0.008,
  flattenLeadSecs: 0,
  probeSol: 0.011,
  probeMinReserveSol: 12,
  probeMaxHoldSlots: 80,
  probeTakeProfit: 0.03,
  probeStopLoss: 0.03,
  probesPerHour: 1,
  maxProbesOpen: 1,
};

const LAMPORTS = 1_000_000_000;
const CURVE_FEE = 0.0125;

interface TapeTrade {
  slot: number;
  buy: boolean;
  sol: number;
  user: string;
  price: number;
}

interface Tape {
  createdSlot: number | null;
  trades: TapeTrade[];
  entries: number;
  lastExitSlot: number;
}

interface Held {
  kind: 'main' | 'probe';
  openedSlot: number;
  peakValueSol: number;
  exiting: boolean;
  filled: boolean;
}

/** What selling the whole position would return right now, in SOL, fees deducted. */
function closeValueSol(state: BotState, mint: Pubkey, markVq: bigint, markVt: bigint): number {
  const pos = state.positions.get(mint);
  if (pos === undefined) return 0;
  const tokens = Number(pos.token_amount);
  if (tokens <= 0) return 0;
  const vq = Number(markVq);
  const vt = Number(markVt);
  const gross = (tokens * vq) / (vt + tokens);
  const tx = Number(state.txFeeLamports());
  return gross * (1 - CURVE_FEE) / LAMPORTS - tx / LAMPORTS;
}

export function createStrategy(p: Params = DEFAULT_PARAMS) {
  const tapes = new Map<Pubkey, Tape>();
  const held = new Map<Pubkey, Held>();
  /** Distinct mints with at least one finished round trip of probe size or more. */
  const roundTripMints = new Set<Pubkey>();
  /** Cost basis remembered per mint so a closed trip can be counted once. */
  const openCost = new Map<Pubkey, number>();
  let firstBlockTime: number | null = null;
  let lastBlockTime: number | null = null;
  /** Realised SOL banked in the current hour bucket, and the bucket itself. */
  let hourBucket = -1;
  let hourBankedSol = 0;
  let finishedTrips = 0;

  const tapeOf = (mint: Pubkey): Tape => {
    let t = tapes.get(mint);
    if (t === undefined) {
      t = { createdSlot: null, trades: [], entries: 0, lastExitSlot: -1_000_000_000 };
      tapes.set(mint, t);
    }
    return t;
  };

  const entrySignal = (t: Tape, now: number, reserveSol: number): boolean => {
    if (reserveSol < p.minReserveSol || reserveSol > p.maxReserveSol) return false;
    if (t.createdSlot === null || now - t.createdSlot < p.minAgeSlots) return false;
    const from = now - p.window;
    let buySol = 0;
    let sellSol = 0;
    let buys = 0;
    let startPrice = -1;
    let high = 0;
    let last = 0;
    const byUser = new Map<string, number>();
    for (const tr of t.trades) {
      if (tr.slot <= from) {
        startPrice = tr.price;
        continue;
      }
      if (startPrice < 0) startPrice = tr.price;
      if (tr.buy) {
        buySol += tr.sol;
        buys += 1;
        byUser.set(tr.user, (byUser.get(tr.user) ?? 0) + tr.sol);
      } else {
        sellSol += tr.sol;
      }
      if (tr.price > high) high = tr.price;
      last = tr.price;
    }
    if (buys < p.minBuys || byUser.size < p.minBuyers) return false;
    if (buySol - sellSol < p.minNetSol) return false;
    if (startPrice <= 0 || high <= 0) return false;
    const up = last / startPrice - 1;
    if (up < p.minPriceUp || up > p.maxPriceUp) return false;
    if (last < high * p.nearHigh) return false;
    let top = 0;
    for (const v of byUser.values()) if (v > top) top = v;
    if (buySol > 0 && top > p.maxBuyerShare * buySol) return false;
    return true;
  };

  const recentFlow = (t: Tape, now: number, w: number): number => {
    let net = 0;
    for (let i = t.trades.length - 1; i >= 0; i -= 1) {
      const tr = t.trades[i]!;
      if (tr.slot <= now - w) break;
      net += tr.buy ? tr.sol : -tr.sol;
    }
    return net;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const orders: OrderInput[] = [];
      const orderCap = state.hello.caps.max_orders_per_batch;
      const txSol = Number(state.txFeeLamports()) / LAMPORTS;

      // ---- fold fills: track realised results and finished round trips ----
      for (const f of batch.fills) {
        if (f.client_id.startsWith('_')) continue;
        if (f.status !== 'filled') continue;
        if (f.side === 'buy') {
          openCost.set(f.mint, (openCost.get(f.mint) ?? 0) + Number(f.quote_lamports) / LAMPORTS);
        } else {
          const h = held.get(f.mint);
          if (h !== undefined) h.filled = true;
          if (!state.positions.has(f.mint)) {
            const spent = openCost.get(f.mint) ?? 0;
            if (spent >= 0.01) {
              roundTripMints.add(f.mint);
              finishedTrips += 1;
            }
            openCost.delete(f.mint);
            // A sell that empties the position banks its result into this hour.
            hourBankedSol += Number(f.quote_lamports) / LAMPORTS - spent;
          }
        }
      }

      // ---- fold events into tapes and the wall-clock view ----
      const traded = new Set<Pubkey>();
      for (const e of batch.events) {
        if (e.block_time !== null) {
          if (firstBlockTime === null) firstBlockTime = e.block_time;
          if (lastBlockTime === null || e.block_time > lastBlockTime) lastBlockTime = e.block_time;
        }
        if (e.event === 'CreateEvent') {
          tapeOf(e.mint).createdSlot = e.slot;
        } else if (e.event === 'TradeEvent') {
          const t = tapeOf(e.mint);
          t.trades.push({
            slot: e.slot,
            buy: e.is_buy,
            sol: Number(e.sol_amount) / LAMPORTS,
            user: e.user,
            price: Number(e.virtual_quote_reserves) / Math.max(1, Number(e.virtual_token_reserves)),
          });
          traded.add(e.mint);
        }
      }
      const keep = Math.max(p.window, p.fadeWindow) + 5;
      for (const mint of traded) {
        const t = tapes.get(mint)!;
        let cut = 0;
        while (cut < t.trades.length && t.trades[cut]!.slot <= now - keep) cut += 1;
        if (cut > 0) t.trades.splice(0, cut);
      }

      // ---- hour bookkeeping for the pacemaker ----
      let secsIntoHour = -1;
      if (lastBlockTime !== null) {
        const bucket = Math.floor(lastBlockTime / 3600);
        if (bucket !== hourBucket) {
          hourBucket = bucket;
          hourBankedSol = 0;
        }
        secsIntoHour = lastBlockTime - bucket * 3600;
      }
      const flattening = secsIntoHour >= 0 && secsIntoHour >= 3600 - p.flattenLeadSecs;
      const hourDone = hourBankedSol >= p.hourlyTargetSol;

      const marks = new Map(batch.marks.map((m) => [m.mint, m] as const));
      const pendingMints = new Set<Pubkey>();
      const pendingSell = new Set<Pubkey>();
      for (const po of state.pending.values()) {
        pendingMints.add(po.order.mint);
        if (po.order.side === 'sell') pendingSell.add(po.order.mint);
      }

      // ---- exits first: main and probe positions share one rule set ----
      for (const [mint, h] of held) {
        const pos = state.positions.get(mint);
        if (pos === undefined) {
          if (!pendingMints.has(mint)) {
            held.delete(mint);
            const t = tapeOf(mint);
            if (h.filled) t.lastExitSlot = now;
            else t.entries -= 1;
          }
          continue;
        }
        h.filled = true;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        const mk = marks.get(mint);
        const vq = mk ? BigInt(mk.virtual_quote_reserves) : curve.virtual_quote_reserves;
        const vt = mk ? BigInt(mk.virtual_token_reserves) : curve.virtual_token_reserves;
        const value = closeValueSol(state, mint, vq, vt);
        const cost = Number(pos.cost_lamports) / LAMPORTS;
        if (value > h.peakValueSol) h.peakValueSol = value;
        let exit = h.exiting || flattening;
        if (h.kind === 'main') {
          if (!exit && value >= cost * (1 + p.takeProfit)) exit = true;
          if (!exit && value <= cost * (1 - p.stopLoss)) exit = true;
          if (!exit && h.peakValueSol >= cost * (1 + p.trailArm) && value <= h.peakValueSol * (1 - p.trailDrop)) exit = true;
          if (!exit && recentFlow(tapeOf(mint), now, p.fadeWindow) < -p.fadeNetSol) exit = true;
          if (!exit && now - h.openedSlot > p.maxHoldSlots) exit = true;
        } else {
          if (!exit && value >= cost * (1 + p.probeTakeProfit)) exit = true;
          if (!exit && value <= cost * (1 - p.probeStopLoss)) exit = true;
          if (!exit && now - h.openedSlot > p.probeMaxHoldSlots) exit = true;
        }
        if (!exit || pendingSell.has(mint)) continue;
        if (orders.length >= orderCap) break;
        h.exiting = true;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 });
      }

      // ---- no new risk while flattening, or once the hour has banked its target ----
      if (flattening) return orders;

      let free = Number(state.freeCashLamports()) / LAMPORTS;
      let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
      let mainOpen = 0;
      let probesOpen = 0;
      let exposure = 0;
      for (const [mint, h] of held) {
        if (h.kind === 'main') {
          mainOpen += 1;
          exposure += Number(state.positions.get(mint)?.cost_lamports ?? 0n) / LAMPORTS;
        } else {
          probesOpen += 1;
        }
      }

      // ---- main entries ----
      if (!hourDone) {
        for (const mint of traded) {
          if (orders.length >= orderCap) break;
          if (slotsLeft <= 0 || mainOpen >= p.maxMainOpen) break;
          if (held.has(mint) || pendingMints.has(mint) || state.positions.has(mint)) continue;
          const curve = state.curves.get(mint);
          if (curve === undefined || curve.complete) continue;
          const t = tapes.get(mint)!;
          if (t.entries >= p.maxEntriesPerCurve) continue;
          if (now - t.lastExitSlot < p.cooldownSlots) continue;
          const reserveSol = Number(curve.real_quote_reserves) / LAMPORTS;
          if (!entrySignal(t, now, reserveSol)) continue;
          const capSol = Number(state.maxBuyLamports(mint)) / LAMPORTS;
          let amount = Math.min(capSol, p.stakeSol, p.maxExposureSol - exposure);
          if (amount > free - txSol) amount = free - txSol;
          if (amount < p.minBuySol) continue;
          orders.push({
            side: 'buy',
            mint,
            quote_lamports: BigInt(Math.floor(amount * LAMPORTS)),
            max_slippage_bps: p.buySlipBps,
          });
          held.set(mint, { kind: 'main', openedSlot: now, peakValueSol: 0, exiting: false, filled: false });
          t.entries += 1;
          free -= amount + txSol;
          exposure += amount;
          slotsLeft -= 1;
          mainOpen += 1;
        }
      }

      // ---- probe sleeve: keep the round-trip count on pace ----
      if (firstBlockTime !== null && lastBlockTime !== null && slotsLeft > 0 && probesOpen < p.maxProbesOpen) {
        const elapsedHours = Math.max(0, (lastBlockTime - firstBlockTime) / 3600);
        const wanted = Math.floor(elapsedHours * p.probesPerHour) + 2;
        if (roundTripMints.size < 21 && roundTripMints.size + probesOpen < wanted) {
          for (const mint of traded) {
            if (orders.length >= orderCap || slotsLeft <= 0 || probesOpen >= p.maxProbesOpen) break;
            if (held.has(mint) || pendingMints.has(mint) || state.positions.has(mint)) continue;
            if (roundTripMints.has(mint)) continue;
            const curve = state.curves.get(mint);
            if (curve === undefined || curve.complete) continue;
            const reserveSol = Number(curve.real_quote_reserves) / LAMPORTS;
            if (reserveSol < p.probeMinReserveSol) continue;
            // Probes ride curves whose recent flow is already positive, so the
            // tiny round trip starts with the tape rather than against it.
            if (recentFlow(tapeOf(mint), now, 15) <= 0) continue;
            const capSol = Number(state.maxBuyLamports(mint)) / LAMPORTS;
            const amount = Math.min(capSol, p.probeSol);
            if (amount < 0.01) continue;
            if (free < amount + 2 * txSol) break;
            orders.push({
              side: 'buy',
              mint,
              quote_lamports: BigInt(Math.floor(amount * LAMPORTS)),
              max_slippage_bps: p.buySlipBps,
            });
            held.set(mint, { kind: 'probe', openedSlot: now, peakValueSol: 0, exiting: false, filled: false });
            free -= amount + txSol;
            slotsLeft -= 1;
            probesOpen += 1;
          }
        }
      }

      return orders;
    },
  };
}
