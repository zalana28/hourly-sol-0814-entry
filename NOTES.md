# Notes — Washout Rotation

Bounty: `u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc`
(Hourly SOL/USDC Paper Trading Challenge (Dec 25)), $2.01 pot, top 5,
free entry, deadline 2026-12-27T00:00:00Z. Harness `bars-replay/v1`,
template `solana-bars-1h`: 7 symbols (FARTCOIN, JITOSOL, POPCAT, RAY, SOL,
WETH, WIF), hourly bars, $10,000 paper capital, 25% max weight per symbol,
10 bps fee, 5 bps modelled slippage plus constant-product pool impact,
orders decided on bar k fill at bar k+1's open. Guardrails: at least
8 trades, max drawdown at most 25%. A prize requires net PnL above the
house equal-weight buy-and-hold baseline on the final window (72 unseen
hourly bars after the deadline); ranking is by net PnL.

## What the dev data said

The published dev window is 136 hourly bars and broadly falling (every
symbol down 3–15%). Pooled across symbols, a drop of more than 3% over
6 hours was followed by about +1.1% over the next 6 hours, and a drop of
more than 3% over 24 hours by about +2.3% over the next 24, while strong
12–24h momentum tended to fade (negative correlation with the next hour).
That pointed at mean reversion after washouts, not trend chasing — and at
cash as the default, since buy-and-hold lost $869.34 (−8.69%) on dev.

## Strategy (main.ts)

- Features per symbol from closes seen so far: 12h return (scaled threshold
  while fewer than 12 hours are available), last-hour and 3h returns, and
  whether the close is at/below its trailing-24 mean.
- Entry: 12h return ≤ −3.5% (scaled by √(hours/12) early on), last hour
  ≥ −1.5%, 3h return ≥ −2%, below the trailing mean, not already held,
  not pending, cooldown expired. Deepest washouts first, at most two new
  positions per bar, sized 24% of equity, total exposure capped at 88%.
- Exit: +2.2% take-profit, −5% stop, or 36 bars held. 12-bar cooldown
  before re-buying the same symbol.
- Minimum-trade insurance: from bar 54, if fewer than 10 trades have
  filled or are pending and nothing else is ordered, buy the two most
  oversold symbols at 15% each (relaxed threshold, still dip buys).
- `max_slippage_bps` 150 on buys (do not chase a bouncing open), 300 on
  sells (exits should fill). Deterministic: no clock, randomness, network
  or environment reads; the vendored kit shim (`vendor/makefun-bars.ts`)
  owns the wire protocol.

## Verification

- Exact local grading with the competition kit
  (`grade-local --driver process --worktree`): **net PnL +$684.90**
  (+6.85% on $10,000), max drawdown 1.56%, 29 trades, 7 symbols,
  fees $67.63, all guardrails compliant, second execution reproduced
  byte-for-byte (`l1.reproduced: true`). Net PnL at 2× fees: +$616.00.
- House buy-and-hold baseline on the same dev window, same grader:
  **−$869.34**, so the dev margin over buy-and-hold is about +$1,554.
- Rolling 72-bar slices of the dev window (final-window length, approximate
  local simulator validated against the exact grader): mean net about
  +$45 per slice, beating buy-and-hold in 6 of 9 slices, at least 12
  trades per slice. Slices overlap and share the dev regime, so this is a
  robustness check, not an out-of-sample estimate.
- Design choices that were tested and rejected on dev: a trend/participation
  sleeve (bought false rallies; removing it improved both the full window
  and the slices), exiting as soon as price returned to its mean (cut
  rebounds short), and a second averaging-down tranche (never fired at the
  chosen size).
- No lookahead: features use only closes up to the current batch, and the
  harness fills orders at the next bar's open.
