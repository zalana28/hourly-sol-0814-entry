// Washout Rotation — a mean-reversion hourly bars bot for make.fun's
// "Hourly SOL/USDC Paper Trading Challenge (Dec 25)" (bars-replay/v1).
//
// Idea, in one paragraph: the prize gate is beating an equal-weight
// buy-and-hold of the whole universe and the ranking is raw net PnL, so the
// bot's default state is CASH. It only spends when the tape offers a
// washout: a symbol down hard over the last ~12 hours, below its trailing
// mean, whose fall has paused (not still crashing this hour or over the
// last three). In the published dev window, sharp 12-hour drops tended to
// bounce over the following hours while chasing strength tended to fade, so
// the bot buys the washout near the 25% weight cap, holds through the
// rebound, and exits at a fixed take-profit, a stop, or a time limit — then
// cools down before it may buy the same symbol again, so one falling knife
// cannot be re-bought bar after bar. A late minimum-trade insurance takes
// the most oversold symbols if the tape offered nothing, so the 8-trade
// guardrail is met even in a quiet window. Everything is decided from bars
// already seen (orders fill at the next bar's open), with no clock, no
// randomness and no network, so two runs produce byte-identical action logs.

import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

// ---- tunables (fractions, not percents) ------------------------------------
const DIP_DROP_12H = 0.035; // 12h fall that counts as a washout
const DIP_LAST_HOUR_FLOOR = -0.015; // ...but not if it is still crashing now
const DIP_MIN_RET3 = -0.02; // the fall must have paused over the last 3 hours
const DIP_SIZE = 0.24; // of equity, near the 25% weight cap
const DIP_TAKE_PROFIT = 0.022;
const DIP_STOP = -0.05;
const DIP_MAX_AGE = 36; // bars
const MAX_EXPOSURE = 0.88; // keep a cash reserve; also bounds drawdown
const COOLDOWN_AFTER_SELL = 12; // bars before the same symbol can be re-bought
const INSURANCE_FROM_SEQ = 54; // late-window minimum-trade insurance
const SLIP_BUY = 150; // max_slippage_bps: do not chase a bouncing open
const SLIP_SELL = 300; // exits should fill

interface Features {
  symbol: string;
  ret12: number; // return over the last min(12, available) hours
  hours: number; // hours actually spanned by ret12
  lastHour: number;
  ret3: number;
  belowMean: boolean; // close at or below its trailing-24 mean
}

const closes = new Map<string, number[]>();
const entrySeq = new Map<string, number>();
const pendingBuy = new Set<string>();
const cooldownUntil = new Map<string, number>();
let filledTrades = 0;

function features(symbol: string): Features | null {
  const cs = closes.get(symbol);
  if (!cs || cs.length < 2) return null;
  const last = cs[cs.length - 1]!;
  const hours = Math.min(12, cs.length - 1);
  const ret12 = last / cs[cs.length - 1 - hours]! - 1;
  const lastHour = last / cs[cs.length - 2]! - 1;
  const ret3 = cs.length > 3 ? last / cs[cs.length - 4]! - 1 : lastHour;
  let belowMean = true;
  if (cs.length >= 8) {
    const window = cs.slice(-24);
    const mean = window.reduce((a, b) => a + b, 0) / window.length;
    belowMean = last <= mean;
  }
  return { symbol, ret12, hours, lastHour, ret3, belowMean };
}

await runBars({
  onBatch(state, batch) {
    for (const bar of batch.bars) {
      const cs = closes.get(bar.symbol) ?? [];
      cs.push(Number(bar.c));
      closes.set(bar.symbol, cs);
    }
    for (const fill of batch.fills) {
      if (fill.status === 'filled') filledTrades += 1;
      if (fill.side === 'buy') pendingBuy.delete(fill.symbol);
    }
    if (state.warmingUp) return [];

    const seq = state.seq;
    const equity = Number(state.equity);
    const minNotional = Number(state.hello.fees.min_notional_quote_units);
    const orders: OrderInput[] = [];
    let cashLeft = Number(state.cash);

    const feats = new Map<string, Features>();
    for (const s of state.hello.symbols) {
      const f = features(s.symbol);
      if (f && f.hours >= 6) feats.set(s.symbol, f);
    }

    const heldValue = (symbol: string): number => {
      const p = state.positions.get(symbol);
      return p ? Number(state.value(symbol, p.qty)) : 0;
    };
    let exposure = 0;
    for (const symbol of state.positions.keys()) exposure += heldValue(symbol);
    exposure = equity > 0 ? exposure / equity : 0;

    const buy = (symbol: string, fraction: number): boolean => {
      const room = Number(state.weightRoom(symbol)) * 0.98;
      const budget = Math.min(fraction * equity, room, cashLeft * 0.98, (MAX_EXPOSURE - exposure) * equity);
      const notional = Math.floor(budget);
      if (notional < minNotional) return false;
      orders.push({ side: 'buy', symbol, notional_quote_units: BigInt(notional), max_slippage_bps: SLIP_BUY });
      cashLeft -= notional;
      exposure += notional / equity;
      pendingBuy.add(symbol);
      if (!entrySeq.has(symbol)) entrySeq.set(symbol, seq);
      return true;
    };

    // ---- exits: take-profit, stop, or time limit ---------------------------
    for (const [symbol, pos] of state.positions) {
      const value = heldValue(symbol);
      const unreal = pos.cost > 0n ? value / Number(pos.cost) - 1 : 0;
      const age = seq - (entrySeq.get(symbol) ?? seq);
      if ((unreal >= DIP_TAKE_PROFIT || unreal <= DIP_STOP || age >= DIP_MAX_AGE) && pos.qty > 0n) {
        orders.push({ side: 'sell', symbol, qty: pos.qty, max_slippage_bps: SLIP_SELL });
        entrySeq.delete(symbol);
        cooldownUntil.set(symbol, seq + COOLDOWN_AFTER_SELL);
        exposure -= value / equity;
      }
    }

    const buyable = (symbol: string): boolean =>
      !state.positions.has(symbol) && !pendingBuy.has(symbol) && seq >= (cooldownUntil.get(symbol) ?? 0);

    // ---- washout entries, deepest first, at most two new per bar -----------
    const dips = [...feats.values()]
      .filter((f) => {
        const threshold = DIP_DROP_12H * Math.sqrt(f.hours / 12);
        return (
          f.ret12 <= -threshold &&
          f.lastHour >= DIP_LAST_HOUR_FLOOR &&
          f.ret3 >= DIP_MIN_RET3 &&
          f.belowMean &&
          buyable(f.symbol)
        );
      })
      .sort((a, b) => a.ret12 - b.ret12);
    let newDips = 0;
    for (const f of dips) {
      if (newDips >= 2) break;
      if (buy(f.symbol, DIP_SIZE)) newDips += 1;
    }

    // ---- minimum-trade insurance -------------------------------------------
    // Guardrail: at least 8 trades. If the tape offered nothing by late in a
    // 72-bar window, take the most oversold symbols anyway (still dip buys,
    // just at a relaxed threshold) rather than fail the guardrail.
    if (seq >= INSURANCE_FROM_SEQ && filledTrades + pendingBuy.size < 10 && orders.length === 0) {
      const candidates = [...feats.values()].filter((f) => buyable(f.symbol)).sort((a, b) => a.ret12 - b.ret12);
      for (const f of candidates.slice(0, 2)) buy(f.symbol, 0.15);
    }

    return orders.slice(0, state.hello.caps.max_orders_per_bar);
  },
});
