# pumpfun-6h-paper-bot

[![make.fun · u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8/ezradesmonds/pumpfun-6h-paper-bot/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8/ezradesmonds/pumpfun-6h-paper-bot/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8)

A patient-momentum bot for make.fun's "Pump.fun 6H Paper Bot Sprint: Free Entry, Top 3 Win" bounty ($2 USDC). It trades 10 SOL of paper money on a 6-hour pump.fun bonding-curve replay, buying only established runners — coins up >50% over 60 slots and >30% over 100 slots, near their window high, with real SOL reserves of 10–80 — in stakes of up to 0.75 SOL, and exits on a loose −25% stop, a creator sell, or a 600-slot time limit. See STRATEGY.md for how it decides.

## Run it

```sh
node main.ts
```

It speaks `agent-fun/replay/v2` on stdin/stdout: one JSON batch per line in, one JSON reply per line out. Node 22.18+ (TypeScript as-is), standard library only, no network, fully deterministic — two runs produce byte-identical action logs.

Dev-window grade (kit dev data, `grade-local --driver process`): net PnL **+2.828 SOL**, 62 coins with round trips ≥ 0.01 SOL, max drawdown **4.17%**, 120 fills, deterministic (two runs byte-identical). Details in STRATEGY.md.

---

