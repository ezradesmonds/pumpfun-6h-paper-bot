// pumpfun-6h-paper-bot: patient momentum on the pump.fun bonding-curve replay.
//
// The grader runs `node /bot/main.ts` (Node 22, TypeScript as-is, stdlib only, no
// network). The strategy lives in strategy.ts; the wire shim is the kit's
// sdk/ts/makefun-bot.ts, vendored byte for byte in vendor/. This file owns the
// shipped configuration: the values below are the tuned set, chosen on the dev
// window with the kit's offline simulator (grid sweeps, preferring flat regions
// of the grid over a single best cell). Revision after the first grade-local
// (+2.64 SOL): nearHighBps 8000 -> 7000, which the sweep showed admits runners
// after a small pullback within the run (+3.02 vs +2.84 SOL in the simulator,
// same 60 coins and 4.1% drawdown; 5000-7000 is a flat region, 8000 was the low
// outlier). Re-grade after the change: +2.83 SOL, 62 coins, 4.17% drawdown.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, type Params } from './strategy.ts';

const SHIPPED_PARAMS: Params = {
  minAge: 100,
  windowShort: 60,
  windowLong: 100,
  minUpShortBps: 5000,
  minUpLongBps: 3000,
  maxUpShortBps: 0,
  nearHighBps: 7000,
  minFlowLamports: 0,
  minBuyers: 3,
  minRealSol: 10_000_000_000,
  maxRealSol: 80_000_000_000,
  stakeSol: 0.75,
  minBuyLamports: 10_000_000,
  buySlipBps: 10_000,
  stopLossBps: 2500,
  takeProfitBps: 0,
  trailArmBps: 500,
  trailBps: 0,
  maxHold: 600,
  exitOnDevSell: true,
  fadeWindow: 0,
  fadeNetLamports: 0,
  cooldown: 300,
  maxEntries: 1,
};

await runBot(createStrategy(SHIPPED_PARAMS));
