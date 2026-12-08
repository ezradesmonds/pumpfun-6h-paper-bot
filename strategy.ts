// Patient momentum for the pump.fun bonding-curve replay (agent-fun/replay/v2).
//
// What the dev window showed, measured before writing this bot:
//  - The first 1-2 slots after a coin appears hold all of the launch run-up (mean
//    price +40% within a slot of creation) and the 2-slot fill latency makes that
//    move uncatchable, so this bot does not snipe launches.
//  - What does persist is medium-horizon momentum: coins up >50% over the last
//    60 slots and >30% over the last 100 keep rising on average over the next
//    100-300 slots, while coins down >20% keep falling. So the bot buys
//    established runners only — never dips, never fresh launches — in small fixed
//    stakes, and exits on a loose stop or a time limit so capital recycles to
//    fresh runners and the 20-coin bar is met. Tight stops and trailing stops
//    both tested worse: they cut the runners that pay for the losers.
//  - Fees are ~2.5% curve + 105k lamports per order, so buys are sized at up to
//    0.75 SOL (capped at 1% of the coin's real SOL reserve) to keep the fixed tx
//    fee negligible.
//
// Deterministic: no clock, no randomness, no I/O; iteration only over
// insertion-ordered maps fed by the batch stream.

import { BPS, type Batch, type BotState, type OrderInput, type Pubkey } from './vendor/makefun-bot.ts';

export interface Params {
  /** Slots since CreateEvent before a coin may be bought. */
  minAge: number;
  /** Momentum lookbacks in slots. */
  windowShort: number;
  windowLong: number;
  /** Price now over price windowShort slots ago, in bps (5000 = +50%). */
  minUpShortBps: number;
  /** Price now over price windowLong slots ago, in bps. 0 = this leg off. */
  minUpLongBps: number;
  /** Upper bound on the short-window rise: skip coins that already ran too far. 0 = off. */
  maxUpShortBps: number;
  /** Price now at least this share (bps) of the short window's high. */
  nearHighBps: number;
  /** Net buy SOL (buys minus sells) over the short window must exceed this (lamports). */
  minFlowLamports: number;
  /** Distinct buyers in the short window, at least. */
  minBuyers: number;
  /** Real SOL reserve window at entry (lamports). */
  minRealSol: number;
  maxRealSol: number;
  /** SOL per position. */
  stakeSol: number;
  /** Smallest single buy worth paying the tx fee for (lamports). */
  minBuyLamports: number;
  /** Slippage allowed on buys (bps). */
  buySlipBps: number;
  /** Exit when the position is worth this much under its cost (bps). */
  stopLossBps: number;
  /** Exit when the position is worth this much over its cost (bps). 0 = off. */
  takeProfitBps: number;
  /** Trailing stop arms once value reaches cost * (1 + trailArmBps). */
  trailArmBps: number;
  /** Exit on a fall of trailBps from the position's best value. 0 = off. */
  trailBps: number;
  /** Exit after holding this many slots. */
  maxHold: number;
  /** Exit when the creator sells while held. */
  exitOnDevSell: boolean;
  /** Exit when net SOL over fadeWindow slots falls below -fadeNetLamports. 0 = off. */
  fadeWindow: number;
  fadeNetLamports: number;
  /** Slots to wait after an exit before the same coin may be bought again. */
  cooldown: number;
  /** Most entries per coin over the run. */
  maxEntries: number;
}

/** The shipped values live in main.ts (SHIPPED_PARAMS); this module is pure
 *  logic and takes its parameters as an argument. */

const LAMPORTS = 1_000_000_000;
const CURVE_FEE_BPS = 125n;

/** What selling `tokens` against (vq, vt) pays after curve fees (95 + 30 bps). */
function sellValue(tokens: bigint, vq: bigint, vt: bigint): bigint {
  if (tokens <= 0n || vt <= 0n) return 0n;
  const q = (tokens * vq) / (vt + tokens);
  return q - (q * CURVE_FEE_BPS + BPS - 1n) / BPS;
}

interface Trade {
  slot: number;
  buy: boolean;
  sol: number;
  user: Pubkey;
  price: number;
}

interface Tape {
  created: number | null;
  creator: Pubkey | null;
  trades: Trade[];
  entries: number;
  lastExit: number;
  devSold: boolean;
}

interface Held {
  openedSlot: number;
  peakValue: bigint;
  txPaid: bigint;
  exiting: boolean;
}

export function createStrategy(p: Params): { onBatch(state: BotState, batch: Batch): OrderInput[] } {
  const tapes = new Map<Pubkey, Tape>();
  const held = new Map<Pubkey, Held>();
  const keep = Math.max(p.windowShort, p.windowLong, p.fadeWindow) + 10;

  const tapeOf = (mint: Pubkey): Tape => {
    let t = tapes.get(mint);
    if (t === undefined) {
      t = { created: null, creator: null, trades: [], entries: 0, lastExit: -1e12, devSold: false };
      tapes.set(mint, t);
    }
    return t;
  };

  /** Net SOL flow and distinct buyers over the last `w` slots, plus start/high/last price. */
  const windowStats = (t: Tape, now: number, w: number) => {
    const from = now - w;
    let net = 0;
    let start = -1;
    let high = 0;
    let last = 0;
    const buyers = new Set<Pubkey>();
    for (const tr of t.trades) {
      if (tr.slot <= from) {
        start = tr.price;
        continue;
      }
      if (start < 0) start = tr.price;
      if (tr.buy) {
        net += tr.sol;
        buyers.add(tr.user);
      } else {
        net -= tr.sol;
      }
      if (tr.price > high) high = tr.price;
      last = tr.price;
    }
    return { net, start, high, last, buyers: buyers.size };
  };

  const entryOk = (t: Tape, now: number, rqSol: number): boolean => {
    if (rqSol < p.minRealSol / LAMPORTS || rqSol > p.maxRealSol / LAMPORTS) return false;
    if (t.created === null || now - t.created < p.minAge) return false;
    const s = windowStats(t, now, p.windowShort);
    if (s.start <= 0 || s.last <= 0) return false;
    const upShortBps = Math.floor((s.last / s.start - 1) * 10_000);
    if (upShortBps < p.minUpShortBps) return false;
    if (p.maxUpShortBps > 0 && upShortBps > p.maxUpShortBps) return false;
    if (s.last < (s.high * p.nearHighBps) / 10_000) return false;
    if (s.net * LAMPORTS < p.minFlowLamports) return false;
    if (s.buyers < p.minBuyers) return false;
    if (p.minUpLongBps > 0) {
      const l = windowStats(t, now, p.windowLong);
      if (l.start <= 0) return false;
      const upLongBps = Math.floor((l.last / l.start - 1) * 10_000);
      if (upLongBps < p.minUpLongBps) return false;
    }
    return true;
  };

  const flow = (t: Tape, now: number, w: number): number => {
    let net = 0;
    for (let i = t.trades.length - 1; i >= 0; i--) {
      const tr = t.trades[i]!;
      if (tr.slot <= now - w) break;
      net += tr.buy ? tr.sol : -tr.sol;
    }
    return net;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const traded = new Set<Pubkey>();
      for (const e of batch.events) {
        if (e.event === 'CreateEvent') {
          const t = tapeOf(e.mint);
          t.created = e.slot;
          t.creator = e.creator;
        } else if (e.event === 'TradeEvent') {
          const t = tapeOf(e.mint);
          t.trades.push({
            slot: e.slot,
            buy: e.is_buy,
            sol: Number(e.sol_amount) / LAMPORTS,
            user: e.user,
            price: Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves),
          });
          traded.add(e.mint);
          if (!e.is_buy && t.creator !== null && e.user === t.creator) t.devSold = true;
        }
        // CompleteEvent: the harness closes the position itself; nothing to track.
      }
      for (const mint of traded) {
        const t = tapes.get(mint)!;
        let cut = 0;
        while (cut < t.trades.length && t.trades[cut]!.slot <= now - keep) cut++;
        if (cut > 0) t.trades.splice(0, cut);
      }
      // Track fills: tx fees paid per position, and drop held entries whose position is gone.
      const pendingSell = new Set<Pubkey>();
      for (const po of state.pending.values()) if (po.order.side === 'sell') pendingSell.add(po.order.mint);
      for (const f of batch.fills) {
        if (f.client_id.startsWith('_')) {
          held.delete(f.mint);
          continue;
        }
        if (f.status !== 'rejected') {
          const h = held.get(f.mint);
          if (h !== undefined) h.txPaid += BigInt(f.tx_fee_lamports);
        }
      }
      for (const mint of [...held.keys()]) {
        if (!state.positions.has(mint) && !pendingSell.has(mint) && ![...state.pending.values()].some((po) => po.order.mint === mint)) {
          const t = tapeOf(mint);
          t.lastExit = now;
          held.delete(mint);
        }
      }

      const orders: OrderInput[] = [];
      const cap = state.hello.caps.max_orders_per_batch;
      const tx = state.txFeeLamports();
      const marks = new Map(batch.marks.map((m) => [m.mint, m] as const));

      // Exits first.
      for (const [mint, pos] of state.positions) {
        if (orders.length >= cap) break;
        if (pendingSell.has(mint)) continue;
        const h = held.get(mint);
        if (h === undefined || h.exiting) continue;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        const mk = marks.get(mint);
        const vq = mk ? BigInt(mk.virtual_quote_reserves) : curve.virtual_quote_reserves;
        const vt = mk ? BigInt(mk.virtual_token_reserves) : curve.virtual_token_reserves;
        const value = sellValue(pos.token_amount, vq, vt) - tx;
        const basis = pos.cost_lamports + h.txPaid;
        if (value > h.peakValue) h.peakValue = value;
        let exit = false;
        if (basis > 0n) {
          if (value * BPS <= basis * (BPS - BigInt(p.stopLossBps))) exit = true;
          if (p.takeProfitBps > 0 && value * BPS >= basis * (BPS + BigInt(p.takeProfitBps))) exit = true;
          if (
            p.trailBps > 0 &&
            h.peakValue * BPS >= basis * (BPS + BigInt(p.trailArmBps)) &&
            value * BPS <= h.peakValue * (BPS - BigInt(p.trailBps))
          ) {
            exit = true;
          }
        }
        if (now - h.openedSlot >= p.maxHold) exit = true;
        const t = tapes.get(mint);
        if (t !== undefined) {
          if (p.exitOnDevSell && t.devSold) exit = true;
          if (p.fadeWindow > 0 && flow(t, now, p.fadeWindow) * LAMPORTS < -p.fadeNetLamports) exit = true;
        }
        if (!exit) continue;
        h.exiting = true;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 });
        tapeOf(mint).lastExit = now;
      }

      // Entries.
      let free = state.freeCashLamports();
      let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
      for (const mint of traded) {
        if (orders.length >= cap || slotsLeft <= 0) break;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (held.has(mint)) continue;
        if ([...state.pending.values()].some((po) => po.order.mint === mint)) continue;
        const t = tapes.get(mint)!;
        if (t.entries >= p.maxEntries) continue;
        if (now - t.lastExit < p.cooldown) continue;
        const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;
        if (!entryOk(t, now, rqSol)) continue;
        const capLamports = state.maxBuyLamports(mint);
        const want = BigInt(Math.floor(p.stakeSol * LAMPORTS));
        let amount = want < capLamports ? want : capLamports;
        if (amount > free - tx) amount = free - tx;
        if (amount < BigInt(p.minBuyLamports)) continue;
        orders.push({ side: 'buy', mint, quote_lamports: amount, max_slippage_bps: p.buySlipBps });
        free -= amount + tx;
        slotsLeft -= 1;
        held.set(mint, { openedSlot: now, peakValue: 0n, txPaid: 0n, exiting: false });
        t.entries += 1;
      }
      return orders;
    },
  };
}
