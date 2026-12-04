# Chaser backtest

This folder replays 1,368,557 real Uniswap v4 swaps from Unichain and Base mainnet through Chaser's move rule, and
compares each result with the same position left alone. Anyone can download the same swaps and get the same numbers.

The question it answers: when the price trends away from a concentrated position, does moving the position next to
the price earn more than leaving it where it was, after paying Reactive to watch the pool?

This model uses a range of plus or minus 10% around the price and moves half a range width past the edge, which is
not how the deployed contracts are set (a range about 10% wide, moved one full width past the edge). For the
deployed contracts, run on a mainnet fork with the real pool, see [`replay/README.md`](replay/README.md).

## Results

A 10,000 USD position with a 10% range, on three Unichain pools over three 14-day markets, plus two Base pools over 7
days that were kept aside to check the rule after it was chosen. "Vs left alone" is Chaser's final value minus the
same position never moved, fees included. "Watching" is what Reactive charges for one `react()` per pool swap.

| Market | Dates (UTC) | Pool | Swaps | Moves | Vs left alone | Watching | Net |
|---|---|---|---:|---:|---:|---:|---:|
| Falling | 2026-11-11 to 11-25 | ETH/USDC 0.05% | 166,838 | 2 | +252 | 3.57 | +248 |
| Falling | 2026-11-11 to 11-25 | USDC/HYPE 0.05% | 238,159 | 2 | +436 | 5.09 | +431 |
| Falling | 2026-11-11 to 11-25 | ETH/USDT0 0.05% | 84,111 | 2 | +159 | 1.80 | +157 |
| Rising | 2026-08-13 to 08-27 | ETH/USDC 0.05% | 102,492 | 2 | +144 | 2.19 | +142 |
| Rising | 2026-08-13 to 08-27 | USDC/HYPE 0.05% | 131,739 | 3 | +375 | 2.82 | +372 |
| Rising | 2026-08-13 to 08-27 | ETH/USDT0 0.05% | 46,233 | 2 | +124 | 0.99 | +123 |
| Sideways | 2026-02-21 to 03-07 | ETH/USDC 0.05% | 231,839 | 0 | 0 | 4.96 | -5 |
| Sideways | 2026-02-21 to 03-07 | USDC/HYPE 0.05% | 137,545 | 0 | 0 | 2.94 | -3 |
| Sideways | 2026-02-21 to 03-07 | ETH/USDT0 0.05% | 118,770 | 0 | 0 | 2.54 | -3 |
| Base, held out | 2026-11-18 to 11-25 | ETH/USDC 0.05% | 65,471 | 0 | 0 | 1.40 | -1 |
| Base, held out | 2026-11-18 to 11-25 | USDC/cbBTC 0.05% | 45,360 | 0 | 0 | 0.97 | -1 |

On the nine Unichain runs (three pools in three markets) the rule made +1,490 USD before watching costs and +1,463 after. It never did worse than
the position left alone: in the sideways market it did not move at all, so it lost only what watching cost, 3 to 5
USD per pool over two weeks. On Base the price never went far enough to trigger a move.

The same windows with a narrow 5% range that follows the price as soon as it leaves lose 785 USD on Unichain and
1,101 USD on Base. Moving too eagerly locks in the loss of every swing, and that is what the distance rule avoids.

`results.json` holds every number above, plus a closer variant (a quarter width instead of a full width) that earned
more on Unichain (+1,764) but lost 425 USD in one sideways window and 128 USD on Base.

## Centering on each move, with a swap

Today's vault does not swap. When the price leaves the range upward the position holds only the quote token, and
Uniswap only takes that token in a range below the price, so the new range ends at the price. If the trend keeps
going, the new range is out of range again at once. The `centered` variant moves at the same moments but swaps the
part it needs to open a range centered on the price, paying the pool fee and the price impact of that swap.

| Market | Pool | Moves | One-sided (today) | Centered | Paid in swaps |
|---|---|---:|---:|---:|---:|
| Falling | ETH/USDC 0.05% | 2 | +252 | +478 | 16 |
| Falling | USDC/HYPE 0.05% | 2 | +436 | +622 | 91 |
| Falling | ETH/USDT0 0.05% | 2 | +159 | +326 | 61 |
| Rising | ETH/USDC 0.05% | 2 | +144 | +473 | 10 |
| Rising | USDC/HYPE 0.05% | 3 | +375 | +861 | 54 |
| Rising | ETH/USDT0 0.05% | 2 | +124 | +414 | 35 |

On the nine Unichain runs, centering made +3,173 USD against +1,490 for one-sided moves, after 267 USD of swap
costs. The sideways and Base windows never moved, so both give the same result there.

Read it as a ceiling, not a promise:

- The swap is priced against the pool's active liquidity at that moment, held constant, with the price assumed to
  come back before the next swap. A swap that crosses into thinner liquidity costs more than this.
- Nothing here models a sandwich on the swap. On mainnet the swap needs a price limit, or a bot can take part of it.
- Thirteen moves in total. The gap is clear in every window that moved, but the sample is small, and the Base
  windows that were held out never moved, so they do not test it.

## What the rule is

The contract asks a vault to move only after the price has gone one full range width past an edge and stayed there:

```solidity
int256 width = int256(w.tickUpper) - int256(w.tickLower);
bool up = int256(tick) >= int256(w.tickUpper) + width;
if (!up && int256(tick) >= int256(w.tickLower) - width) {
```

`contracts/src/ChaserReactive.sol`: with a range from 1,000 to 1,100, nothing happens until the price passes 1,210 or
falls under about 909. Small swings come back on their own and cost nothing; a trend is followed once it is clear.

`simulate.mjs` applies the same rule in price terms (`far = Math.sqrt(1 + k * width)` with `k = 1`): the new range
sits next to the price, built only from the tokens the position already holds, so the replay never swaps either.

## Limits of this test

- It is a model of the past, not a promise. Eleven windows, two chains, one position size.
- The rule (a full width, `k = 1`) was chosen on the nine Unichain runs. The two Base windows were run afterwards
  without changes, but the market was quiet and the rule never fired there, so they only show that it stays out of
  the way.
- ETH/USDC and ETH/USDT0 on Unichain, and ETH/USDC on Base, hold native ETH. Today's vault accepts ERC20 pairs only
  (`contracts/src/ChaserVault.sol`), so on these pools the numbers measure the rule, not something a user can run
  now. On the ERC20 pool alone (USDC/HYPE) the net result is +800 USD.
- Fees: the position earns its share `l / (L + l)` of the fee on the part of each price move inside its range, where
  `L` is the pool's active liquidity at that swap. Adding 10,000 USD would itself move the price a little and change
  `L`; the model ignores that.
- Each move is charged 0.05 USD of gas. A real move on Unichain mainnet costs well under a cent, so this side is
  pessimistic.
- Watching: 0.0117685 REACT per `react()`, measured on Reactive Lasna for a swap that does not trigger a move, at a
  gas price of 100 gwei (the same on Reactive mainnet on 2026-12-01), times the REACT price of 2026-11-25
  (0.00181637 USD). That is 0.0000214 USD per pool swap.
- Block times are turned into timestamps by straight-line interpolation between the first and last block of each
  window.

## Reproduce it

Requires Node.js 24 (`.nvmrc`). No packages to install.

```bash
node backtest/fetch.mjs bear
node backtest/fetch.mjs bull
node backtest/fetch.mjs sideways
RPC_URL=<a Base mainnet RPC that serves old logs> node backtest/fetch.mjs base-holdout
node backtest/simulate.mjs
```

`fetch.mjs` reads the window's blocks and pools from `windows.json` and the RPC and PoolManager from
`config/networks/<network>.json`. It asks for 1,000 blocks at a time, the most the public Unichain and Base endpoints
allow, and stops instead of leaving a gap if a request keeps failing. The public Base endpoint answers "429 Too Many
Requests" to log queries this old, hence `RPC_URL`. The swaps land in `backtest/data/` (about 100 MB, not committed).

`simulate.mjs` takes a few seconds and rewrites `results.json`.

## Files

```
windows.json   the 4 windows: network, block range, pools and their keys
fetch.mjs      downloads every Swap event of a window
simulate.mjs   replays the swaps and writes results.json
results.json   every number on this page
```
