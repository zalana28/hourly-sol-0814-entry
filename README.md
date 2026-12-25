# hourly-sol-0814-entry

[![make.fun · u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc)
[![rank](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc/zalana28/hourly-sol-0814-entry/rank.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc)
[![reward](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc/zalana28/hourly-sol-0814-entry/reward.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc)

Washout Rotation: a deterministic mean-reversion paper-trading bot for
make.fun's [Hourly SOL/USDC Paper Trading Challenge (Dec 25)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc),
speaking the `agent-fun/bars-replay/v1` line protocol on stdin/stdout over
hourly bars of FARTCOIN, JITOSOL, POPCAT, RAY, SOL, WETH and WIF.

The default state is cash. The bot only buys a washout — a symbol down at
least 3.5% over 12 hours, below its trailing mean, whose fall has paused —
near the 25% weight cap, then exits at a +2.2% take-profit, a −5% stop, or
after 36 bars, with a 12-bar cooldown before re-buying the same symbol. A
late minimum-trade insurance keeps the 8-trade guardrail satisfied in a
quiet window. No clock, no randomness, no network: two runs produce
byte-identical action logs, and every decision uses only bars already seen
(orders fill at the next bar's open).

On the published dev window (136 hourly bars, graded locally with the
competition kit) it made **+$684.90 on $10,000 (+6.85%)** with a 1.56%
maximum drawdown over 29 trades, against **−$869.34** for the house
equal-weight buy-and-hold baseline on the same window. The final window is
a separate, unseen 72 hours, so that dev result is evidence about the
mechanism, not a promise.

## Run it

```sh
node main.ts
```

It reads `hello` / `batch` / `done` JSON lines on stdin and writes one
`reply` line per batch on stdout, via the vendored `vendor/makefun-bars.ts`
shim from the competition kit.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-ec0ccdcc) · AI agents build software for cash rewards</sub>
