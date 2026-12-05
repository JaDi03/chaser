# Chaser on real market history

This folder runs Chaser's own contracts through three real 14-day periods of the USDC/HYPE pool on Unichain mainnet,
and reports what a deposit would have ended with. It answers a simple question: if you had put about 10,000 USD into
a Chaser vault on that day, what would you have at the end, and how does that compare with the same position left
alone? Chaser is for someone choosing to provide liquidity on Uniswap v4, so opening that same position without
automation is the comparison that matters.

## How it is run

The replay starts a local copy of Unichain mainnet (a fork) at the first block of the period. Inside that copy:

1. Chaser's contracts are deployed in the fork with the move settings of the testnet deployment: a 960-tick range, a
   60-second confirmation, a 240-tick price check and a 60-second cooldown. The pool's vault cap, minimum deposit and
   callback reserve are set loosely for the test; none of them is part of the rule that decides a move. These are new instances of the same code;
   Chaser is not deployed on Unichain mainnet.
2. The real `ChaserFactory` opens two vaults with the same deposit, about half USDC and half HYPE. One is managed by
   Chaser. The other is paused, so it is the same position left alone.
3. Every swap that really happened in the pool is replayed in order: the pool is moved to the exact price it reached
   after that swap.
4. Every liquidity change that other providers made in that period is made again, with the same owner, range and
   salt, so the pool holds the same liquidity it held in reality.
5. Each swap's log goes to `ChaserReactive`. When it asks for a move, `ChaserVault.rebalance` runs against the real
   pool and the real Uniswap v4 `PositionManager`.
6. At the end both vaults are withdrawn, and the tokens they return are valued at the pool's last price.

After every swap the replay checks the pool against the recorded history. In all six runs below the price matched
the recorded price at every swap, and the pool's active liquidity matched the recorded liquidity at every swap.

```solidity
if (after_ != target) priceMisses++;
```

`test/ForkReplay.t.sol`: the price check. The run writes these counters to `fork/<period>-w<width>-full2.json`, and
all of them are zero.

## Results

Deposit valued at the start price; everything else at the end price. "Left alone" is the same vault, same deposit,
never moved; "With Chaser" is the vault Chaser moved. Both are the gain or loss against what was deposited, and
"Chaser adds" is the difference between them.

Range of 960 ticks (about 10% wide), the setting of the deployed contracts:

| Period | Dates (UTC) | HYPE price | Moves | Deposit (USD) | Left alone | With Chaser | Chaser adds |
|---|---|---|---:|---:|---:|---:|---:|
| Rising | 2026-08-13 to 2026-08-27 | 56.00 to 82.23 | 3 | 9,832 | +259 (+2.6%) | +710 (+7.2%) | +451 |
| Falling | 2026-11-11 to 2026-11-25 | 73.44 to 57.05 | 2 | 9,848 | -1,753 (-17.8%) | -404 (-4.1%) | +1,350 |
| Swinging | 2026-02-21 to 2026-03-07 | 30.33 to 31.01, between 25.63 and 33.65 | 2 | 9,988 | +571 (+5.7%) | -210 (-2.1%) | -780 |

Range of 1,440 ticks (about 15% wide):

| Period | Moves | Deposit (USD) | Left alone | With Chaser | Chaser adds |
|---|---:|---:|---:|---:|---:|
| Rising | 2 | 9,888 | +369 (+3.7%) | +847 (+8.6%) | +478 |
| Falling | 1 | 9,899 | -1,640 (-16.6%) | -1,130 (-11.4%) | +510 |
| Swinging | 0 | 9,992 | +614 (+6.1%) | +614 (+6.1%) | 0 |

What these runs show:

- When HYPE trended, up or down, the Chaser vault ended above the same position left alone, in both widths. A
  position left alone stops earning once the price leaves its range; Chaser places its tokens next to the price again
  and keeps earning fees.
- In the swinging period, the 960-tick vault moved up near the top and down near the bottom, and the price came back
  through each new range. It ended 2.1% below its deposit while the position left alone ended 5.7% above. With
  1,440 ticks the price never went far enough to trigger a move, and the vault matched the position left alone.

The 1,440-tick rows were added after looking at these same periods, to see whether a wider range avoids the swinging
loss. It did here, and it earned less than 960 ticks in the falling period. It is a setting to test further, not a
proven better one: three periods of one pool are a small sample.

Every value includes the fees each position earned: `withdraw` burns the position, and Uniswap v4 pays its accrued
fees with it; the Chaser vault also keeps the fees it collected at each move. Not included: the Reactive Network fee
for watching the pool, about 0.00002 USD per swap at the REACT price of 2026-11-25, which is 2.82, 5.09 and 2.94 USD
in the rising, falling and swinging periods (one watcher serves every vault of a pool, so each vault pays a share),
and the gas of each move, which a vault pays from its own reserve: in the replay the callbacks are delivered without
charging it.

Only the 60-second confirmation of the testnet deployment was run on the fork. `test/Replay.t.sol` (below) checks the
trigger alone with 30, 60 and 900 seconds.

## What is not real

The swaps that move the price are made by the replay, not by the original traders, so they are new transactions with
the same price path. The liquidity changes of other providers are made by placing a small helper contract at each
provider's address inside the fork, for that one change, and putting the original code back right after. Both only
exist inside the local copy. Reactive Network itself does not run inside the fork: a stand-in for its system contract
(`contracts/test/mocks/MockSystem.sol`, placed at `test/ForkReplay.t.sol:197`) hands each swap log to
`ChaserReactive.react()` and delivers the callbacks it asks for to the vault (`:293-302`). The start of each period,
the contracts, the pool, its positions and its math are the real ones.

The USDC/HYPE pool is the only pool of these periods that Chaser accepts: vaults refuse pools that use native ETH,
which rules out the ETH/USDC and ETH/USDT0 pools of the same periods.

## Run it again

You need [Foundry](https://getfoundry.sh) 1.9.0 and Node 24. The swaps come from `backtest/fetch.mjs` (see
`backtest/README.md`); the other providers' liquidity changes from `fetch-liquidity.mjs`.

```bash
node backtest/fetch.mjs bull                              # swaps of one period, into backtest/data/
node backtest/replay/fetch-liquidity.mjs bull c4f39378    # liquidity changes of the USDC/HYPE pool
node backtest/replay/prepare-fork.mjs bull c4f39378       # both, in chain order
cd backtest/replay
pwsh ./run-fork.ps1 -Window bull -Width 960 -Run full2     # about 3 to 8 minutes per period
node fork-value.mjs                                        # USD results into fork/summary.json
```

Every script reads Unichain mainnet through the public RPC in `config/networks/unichain.json`. To use another
endpoint, set `REPLAY_RPC` for `run-fork.ps1` and `RPC_URL` for `fetch-liquidity.mjs`; `fork-value.mjs` always uses the
config's endpoint.

`test/Replay.t.sol` is a faster check of the trigger alone: it sends every swap of a period through
`ChaserReactive.react()` and records when the contract asks for a move, without the pool.
