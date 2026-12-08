# Strategy — pumpfun-6h-paper-bot

## What it trades

Patient momentum on the pump.fun bonding-curve replay. It buys a coin only when
all of these hold on a batch where the coin traded:

- age ≥ 100 slots since its CreateEvent (no launch sniping);
- real SOL reserves between 10 and 80 SOL (so the 1%-of-reserve size cap still
  allows a meaningful buy, and the coin is neither a fresh micro-cap nor a
  nearly-completed curve);
- price up ≥ 50% over the last 60 slots AND ≥ 30% over the last 100 slots;
- price within 30% of its 60-slot high (still near the top, not a dead bounce);
- net buy flow over the last 60 slots ≥ 0 and at least 3 distinct buyers.

One entry per coin, up to 0.75 SOL (capped at 1% of real reserves and by free
cash), at most 5 open positions. No pyramiding.

## Exits

A position is sold whole on the first of:

- value ≤ cost × (1 − 25%) — a loose stop; tighter stops tested worse, they cut
  the runners that pay for the losers;
- the creator sells while held;
- 600 slots held.

No take-profit and no trailing stop: both tested worse on the dev window, they
bank the small wins and cut the multi-x runners. Curve-completing and
end-of-data closes are done by the harness.

## Why this shape

Measured on the dev window before writing the bot:

- The launch run-up is uncatchable: mean price is +40% within one slot of
  creation and the fill latency is 2 slots, so any launch sniper buys the top.
  The kit's sniper pilot loses −0.49 SOL and its momentum pilot −9.61 SOL.
- Medium-horizon momentum persists: coins up >20% over 30 slots keep rising
  +4–9% over the next 100–300 slots; coins down >20% keep falling. Hence buy
  runners, never dips.
- Fees are ~2.5% curve + 105k lamports per order, so stakes must be large
  enough for the fixed tx fee to be negligible — hence 0.75 SOL, not 0.01–0.05.

## Dev-window numbers (kit `grade-local --driver process`, final revision)

- Net PnL: **+2.828 SOL** (+2.643 SOL before the nearHigh 8000 → 7000 revision)
- Coins with round trips ≥ 0.01 SOL: **62** (bar is 20)
- Max drawdown: **4.17%** (bar is ≤ 50%)
- Fills: 120; curve fees 0.405 SOL, tx fees 0.013 SOL
- Concentration: top 3 coins made 53% of gains; net PnL without them is still
  **+0.823 SOL**, so the result is not one coin
- Determinism: the grader's two executions reproduced byte-identical action
  logs (`l1.reproduced: true`)
- Stress (20 rebuilt copies of the dev window): median **−0.748 SOL**,
  p10 −1.705 SOL, p90 −0.095 SOL, 19 of 20 copies below zero, dev score above
  all 20 copies. See the build report for what this does and does not mean.

## Limits

- The edge is concentrated: the best coin is ~25% of net PnL and the first
  half of the window is roughly flat, so on a different 6-hour window this
  shape can plausibly lose money — the stress copies (see build report) show
  the spread.
- It holds at most 5 positions and ~3.75 SOL deployed at once; a window with
  few runners would trade few coins (still above the 20-coin bar on dev).
- It never shorts and never buys a coin twice.
