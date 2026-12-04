<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
  <img src="docs/assets/logo.svg" width="88" alt="Chaser logo">
</picture>

# Chaser

**Keeps your Uniswap v4 liquidity near the price, with nobody watching it.**

[**Live app**](https://chaser-beta.vercel.app/app) ·
[**Website**](https://chaser-beta.vercel.app) ·
[Proof it runs](#proof-it-runs) ·
[How it works](#how-it-works) ·
[Real market history](#run-on-real-market-history) ·
[Safety](#safety-in-the-code) ·
[Try it locally](#try-it-locally)

[![CI](https://github.com/JaDi03/chaser/actions/workflows/ci.yml/badge.svg)](https://github.com/JaDi03/chaser/actions/workflows/ci.yml)
![Status](https://img.shields.io/badge/status-Unichain%20Sepolia%20%2B%20Lasna%20testnet-2ea44f)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[![Uniswap v4](https://img.shields.io/badge/Uniswap-v4-FF007A)](https://docs.uniswap.org/contracts/v4/overview)
[![Reactive Network](https://img.shields.io/badge/Reactive%20Network-Lasna-0d9488)](https://dev.reactive.network)
[![Unichain](https://img.shields.io/badge/Unichain-Sepolia-F50DB4)](https://docs.unichain.org)
[![Solidity](https://img.shields.io/badge/Solidity-0.8.30-363636?logo=solidity&logoColor=white)](https://soliditylang.org)
[![Foundry](https://img.shields.io/badge/Foundry-1.9.0-1f2937)](https://getfoundry.sh)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![wagmi](https://img.shields.io/badge/wagmi-3-1E1E1E?logo=wagmi)](https://wagmi.sh)
[![viem](https://img.shields.io/badge/viem-2-1E1E1E)](https://viem.sh)

</div>

Chaser keeps a Uniswap v4 liquidity position near the price without anyone watching it. A Reactive contract follows
every swap of the pool, and when a trend has clearly left the position behind, the owner's vault moves its liquidity
next to the price. The move never swaps tokens. Built for the Reactive Omni Buildathon, track **Set It and Forget It**.

On a copy of Unichain mainnet, the same contracts went through three real 14-day periods of the USDC/HYPE pool,
507,443 swaps. Compared with the same position left alone, Chaser added +451 USD when the price rose and +1,350 USD
when it fell, and ended 780 USD behind in a period that swung up and down ([details](#run-on-real-market-history)).

What the owner gets:

- **No watching.** The trigger runs inside a Reactive contract, driven by the pool's own swaps. No bot, server or
  private key keeps it alive.
- **No swap.** A move only removes and adds liquidity, so it pays no swap fee and has no price impact at any size,
  and there is no trade for a bot to sandwich.
- **A move needs a real trend.** The price has to go one full range width past an edge and stay there for the
  confirmation window, and the vault checks the live price again before it acts.
- **The funds stay the owner's.** One vault per position, never pooled. Only its owner can withdraw, at any time,
  with or without Reactive.

## For judges

| Criterion | Where to check it |
| --- | --- |
| Execution | [Proof it runs](#proof-it-runs): a swap on Unichain, the `react()` on Lasna and the vault callbacks, linked to the explorers. 26 moves on chain, up and down, across six vaults, up to 2026-12-03. |
| Integration | [How Reactive Network is used](#how-reactive-network-is-used): the Reactive contract keeps each vault's range and confirmation timer as its own state, follows every vault through one subscription, batches up to 8 vaults in one reaction, asks again for a lost callback, and is the only thing that can move a vault. What watching a busy pool costs, measured: [`docs/reactive-economics.md`](docs/reactive-economics.md). |
| Usefulness | [The problem](#the-problem), [Run on real market history](#run-on-real-market-history) (the deployed code on a Unichain mainnet fork, with the case where it does worse) and [Safety, in the code](#safety-in-the-code). |
| Craft | `forge test` (126 tests, including fork tests on the real Uniswap v4 deployment on Unichain Sepolia), 930 of 1,009 mutants killed with every survivor explained ([`contracts/mutation/`](contracts/mutation/README.md)), and CI on every pull request. See [Try it locally](#try-it-locally). |

## Proof it runs

Deployed on Unichain Sepolia (chain 1301), watched from Reactive Lasna (chain 5318007).

| Contract | Address |
| --- | --- |
| ChaserFactory (Unichain Sepolia) | [`0x2588abA4D7a3cA6c705631c8Bc4BaF8C948b994C`](https://sepolia.uniscan.xyz/address/0x2588abA4D7a3cA6c705631c8Bc4BaF8C948b994C) |
| ChaserReactive (Lasna) | [`0xE636cF064317A72b080065C0A54774c0b4197D9e`](https://lasna.reactscan.net/address/0xE636cF064317A72b080065C0A54774c0b4197D9e) |
| Test pool (CTA/CTB, 0.30%) | pool id `0x1fc7cf63ceb382ed71e73b57ec4fb18485a8485ef76f397083d3d579fe99fbf1` |

26 vault moves have happened on chain, up and down, across six vaults (counted up to block 69,486,317, 2026-12-03).
One of them, end to end:

1. A swap pushes the pool past a trigger line: [swap on Unichain](https://sepolia.uniscan.xyz/tx/0x4df9ba6118c349f30af8fa9e039e21b74130e941f33cb4bbbf7fee7f872ff082).
2. After the price holds there for the confirmation window, the Reactive contract asks for a move:
   [react() on Lasna](https://lasna.reactscan.net/tx/0x6a4c74cdd9a4392684ef3877471f1e5ac19d28360a9d1e8dd98d37aa23fe6f30).
3. Five vaults move in the callbacks that follow, for example
   [this one](https://sepolia.uniscan.xyz/tx/0x74405cca80e9497cd269385d4a19fc2f71f6d0937d8ed400ddcd2213f5457fd6).

More recent moves of vault `0x99b3…49C7`: [up](https://sepolia.uniscan.xyz/tx/0x970c244e3a08d46f0fed24903b0bce69b23b04713bcd8df040da40e38a0e3ce7),
[up](https://sepolia.uniscan.xyz/tx/0xdd6fd6c9ef65785ec87fccf3ba843c3fb74af1ba77597766102cb482dc4bc1f3),
[down](https://sepolia.uniscan.xyz/tx/0xba8e34d21e56703fc82c04a389e44172047f3a6875e3d57ba13a935456cb27f3).

The contracts have 126 Foundry tests, including fork tests against the official Uniswap v4 deployment on Unichain
Sepolia. CI runs them on every pull request.

## The problem

A concentrated position earns fees only while the price is inside its range. When a trend carries the price away, the
position stops earning and sits there until the price comes back, which can take days or never happen. Moving it by
hand means watching the market. Moving it with a bot means trusting a server that has to stay online.

Why I built it: I provide liquidity myself, and checking my positions to see which ones fell out of range took time
I did not want to spend. With Chaser the vaults move on their own, and I stay their only owner: nobody else can
withdraw my funds.

## How it works

1. The owner creates a personal vault through the factory and deposits both tokens. The vault opens a range around
   the current price (`contracts/src/ChaserFactory.sol:132-133`), 960 ticks or about 10% wide in this deployment
   (`config/networks/unichain-sepolia.json:49`). If the
   price moved more than the owner allowed since they looked, creation reverts, so a price pushed just before the
   deposit cannot set the range (`:126-130`). Creation also pays the vault's own callback reserve, a fixed amount
   that pays Reactive for delivering its future moves and does not come back on withdraw (`:110-112`, `:124`).
2. The Reactive contract on Lasna receives every swap of the pool and every vault event from the factory, so it knows
   each vault's range without reading the destination chain (`contracts/src/ChaserReactive.sol:116`, `:159`, `:280`).
3. When the price has gone one full range width past an edge and stayed there for the confirmation window, it sends a
   callback to that vault (`contracts/src/ChaserReactive.sol:204-234`).
4. The vault checks the rule again against the live pool price and, if it still holds, removes its liquidity and
   opens a range of the same width right next to the price (`contracts/src/ChaserVault.sol:160-220`).
5. The owner can withdraw everything at any time, with or without Reactive (`contracts/src/ChaserVault.sol:225`), and
   can pause the automation, at most one change every 10 minutes (`:245-248`).

```solidity
bool up = int256(tick) >= int256(w.tickUpper) + width;
if (!up && int256(tick) >= int256(w.tickLower) - width) {
```

`contracts/src/ChaserReactive.sol:206-207`: a move is asked only once the price is a full range width beyond an edge.
Ordinary swings come back inside on their own and never trigger anything.

```solidity
if (block.timestamp < uint256(w.beyondSince) + confirmSeconds) continue;
```

`contracts/src/ChaserReactive.sol:217`: the price has to stay past that line for `confirmSeconds` (60 seconds in this
deployment). A single large swap that pushes the price for one block cannot trigger a move.

## How Reactive Network is used

The automation depends on Reactive: without it the vaults never move. `contracts/src/ChaserReactive.sol` runs on
Lasna and does the work a keeper bot would otherwise do, without a server:

- **It keeps the state itself.** Each vault's range, whether it is paused, when the price crossed its line and
  whether a move is pending live in the Reactive contract (`:14-24`), so `react()` decides without reading Unichain
  (`:159-236`).
- **One subscription follows every vault.** Vaults report their moves, pauses and closing to the factory, and the
  factory republishes each event with the pool id (`contracts/src/ChaserFactory.sol:168-192`). The Reactive contract
  subscribes once to the factory for its pool (`:116`), so a new vault never needs a new subscription.
- **It listens to the pool only when needed.** It subscribes to the pool's swaps while at least one vault is active
  and unsubscribes when the last one closes (`:275-282`), because every swap costs a reaction.
- **One reaction serves several vaults.** A swap that crosses the line of several vaults asks for up to 8 callbacks
  in the same reaction; the vaults left over keep their timer and are asked on a later swap (`:49`, `:219-220`).
  On Lasna, five vaults moved from [one reaction](https://lasna.reactscan.net/tx/0x6a4c74cdd9a4392684ef3877471f1e5ac19d28360a9d1e8dd98d37aa23fe6f30).
- **A lost callback is asked again.** A vault marked pending is asked again once `pendingTimeout` (300 seconds here)
  has passed (`:218`).
- **The vault only obeys this Reactive contract.** `rebalance()` accepts calls only from the callback proxy on behalf
  of this pool's Reactive contract (`contracts/src/ChaserVault.sol:160-165`). A closed vault that still gets a
  callback reports its closing again, so the Reactive contract stops following it (`:167-170`). Every skipped move
  emits `RebalanceSkipped` with its reason, readable on chain (`:53`, `:293`).

What one reaction costs on Lasna, what watching a busy mainnet pool costs per day, and the choices that keep it low:
[`docs/reactive-economics.md`](docs/reactive-economics.md).

## Why the move never swaps

After a trend leaves the range, the position holds only one token: when the price rises the range ends up all in the
quote token, and when it falls, all in the base token. Uniswap v4 accepts a single token in a range that sits entirely
on one side of the price, so the vault places that token in a range touching the price instead of trading half of it:

```solidity
if (movedUp) {
    // the position holds currency1 only: place it just below the price
    newUpper = _floor(tick);
    newLower = newUpper - width;
} else {
    // the position holds currency0 only: place it just above the price
    newLower = _floor(tick) + tickSpacing;
    newUpper = newLower + width;
}
```

`contracts/src/ChaserVault.sol:186-194`. What this design gives the owner:

- **No swap to attack.** A move only removes and adds liquidity, so there is no trade a bot can sandwich. The trigger
  itself is protected: the vault refuses to act if the live price is more than `maxDeviationTicks` away from the
  price Reactive confirmed (`contracts/src/ChaserVault.sol:175-178`), and the confirmation window makes a pushed price
  expensive to hold.
- **No swap fee and no price impact, at any size.** Adding liquidity does not move the price, so a large position
  moves for about the same gas as a small one.
- **The move itself never sells.** A rebalancer that swaps back to the center sells part of the token that just
  fell, near the low. Chaser keeps it and offers it back to the market just above the price, earning fees on the way
  up if the price recovers.
- **No keeper.** The trigger runs inside the Reactive contract, driven by the pool's own swap events. No server,
  scheduled job or private key is needed to move the vaults.
- **Each vault has a single owner.** Funds are never pooled with other users, and only that owner can withdraw.

The tradeoff, stated plainly: in a straight trend with no pullback, the new range sits on the far side of the price
and earns nothing until the price comes back into it. A rebalancer that swaps back to the center would stay in range
there, at the cost of the swap fees, the price impact and the trade exposure above.

## Safety, in the code

Each line below is a check the contracts make, with the place to read it.

- A move is asked only after the price is one full range width past an edge (`contracts/src/ChaserReactive.sol:206-207`)
  and has stayed there for `confirmSeconds` (`:217`).
- When the callback arrives, the vault checks the live pool again and skips the move if the price is more than
  `maxDeviationTicks` from the one Reactive confirmed (`contracts/src/ChaserVault.sol:175-178`), if it moved less than
  `cooldownSeconds` ago (`:174`), or if the price is back inside the line (`:182`).
- Only the Reactive callback proxy, on behalf of this pool's Reactive contract, can call `rebalance`
  (`contracts/src/ChaserVault.sol:160-165`).
- The vault never swaps: it only burns its position and takes the tokens, then mints the new one and pays for it
  (`contracts/src/ChaserVault.sol:264`, `:278`).
- The owner can withdraw everything at any time, with or without Reactive (`contracts/src/ChaserVault.sol:225`).
  Nobody else can withdraw. The owner can also pause the automation, at most one change every 10 minutes (`:245-248`).
- The factory has no owner and no admin: the pool list and every parameter are fixed when it is deployed
  (`contracts/src/ChaserFactory.sol:28`).
- The Reactive contract has an owner, who can pause or resume the automation of the whole pool, stop following a
  vault, and withdraw the REACT that pays for watching (`contracts/src/ChaserReactive.sol:121-148`). None of these
  touch a vault's funds, and each owner can still withdraw.
- The work is bounded: a pool takes at most `maxVaults` vaults (`contracts/src/ChaserReactive.sol:243`), one reaction
  asks for at most 8 callbacks (`:49`, `:220`), and the contract stops receiving the pool's swaps when its last vault
  closes (`:263-281`).

No external firm has audited these contracts. They are deployed on testnet only.

## Run on real market history

To see what Chaser's contracts do with real prices, the same code, with the settings of the testnet deployment
(960-tick range, 60-second confirmation), was deployed on a local copy of Unichain mainnet (a fork) and run
through three real 14-day periods of the USDC/HYPE pool. Every swap of each period was replayed in order, every
liquidity change that other providers made was made again, and the pool matched the recorded price and liquidity at
every one of the 507,443 swaps. The real `ChaserReactive` decided when to move, and the real `ChaserVault` moved
against the real pool and the real Uniswap v4 `PositionManager`. Reactive Network itself does not run inside a fork,
so a stand-in for its system contract handed each swap to `ChaserReactive` and delivered the callbacks it asked for.
A second vault with the same deposit stayed paused, as the position left alone.

Chaser is for someone who already provides liquidity, so the comparison is that same position with and without the
automation. "Left alone" and "With Chaser" are the gain or loss against the same deposit, with the 960-tick range of
the deployed contracts:

| Period | HYPE price | Moves | Deposit (USD) | Left alone | With Chaser | Chaser adds |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Rising, 2026-08-13 to 08-27 | 56.00 to 82.23 | 3 | 9,832 | +259 (+2.6%) | +710 (+7.2%) | +451 |
| Falling, 2026-11-11 to 11-25 | 73.44 to 57.05 | 2 | 9,848 | -1,753 (-17.8%) | -404 (-4.1%) | +1,350 |
| Swinging, 2026-02-21 to 03-07 | 30.33 to 31.01 | 2 | 9,988 | +571 (+5.7%) | -210 (-2.1%) | -780 |

Every value includes the fees each position earned. Not included: Reactive's fee for watching the pool, 2.82, 5.09
and 2.94 USD in the rising, falling and swinging periods, shared by every vault of the pool, and the gas of the moves,
which a vault pays from its own reserve.

In the two trends the position left alone ended out of range and stopped earning, while Chaser kept its tokens next
to the price. In the swinging period the price went up and down by more than a range width, the vault moved at each
turn and the price came back through each new range, so it ended below the position left alone. Running the same
periods with a 1,440-tick range, chosen after looking at them, avoided that move and still added +478 and +510 in the
two trends; it is a setting to test further, not a proven one.

Method, all six runs, what is and is not real, and how to run it again: [`backtest/replay/README.md`](backtest/replay/README.md).

## Try it locally

You need [Foundry](https://getfoundry.sh) 1.9.0, Node 24 and pnpm 11.

```bash
git clone --recurse-submodules https://github.com/JaDi03/chaser.git
cd chaser/contracts
forge build
forge test          # 126 tests; the fork tests read Unichain Sepolia through its public RPC
cd ../web
pnpm install --frozen-lockfile
pnpm dev            # open http://localhost:3000
```

The same app runs at [chaser-beta.vercel.app](https://chaser-beta.vercel.app), with nothing to install.

On the landing page, **Launch App** opens `/app`. Without a wallet you can see the live pool price, every vault move
of the pool and the on-chain proof. With a wallet on Unichain Sepolia you can get the free test tokens, create a
vault, push the price with the test swap buttons and watch your own vault's range move on the chart.

To check the web build the way CI does: `pnpm lint && pnpm typecheck && pnpm test && pnpm build` inside `web/`.

Mutation testing of the three contracts, with the results and the command to run it again:
[`contracts/mutation/README.md`](contracts/mutation/README.md).

## Project structure

```
chaser/
├── contracts/                     Solidity, built and tested with Foundry
│   ├── src/
│   │   ├── ChaserReactive.sol     Reactive contract on Lasna: watches the pool, decides when a vault moves
│   │   ├── ChaserFactory.sol      creates one vault per deposit and republishes vault events for Reactive
│   │   ├── ChaserVault.sol        holds one owner's position; moves it on Reactive's callback, withdraw anytime
│   │   └── test-utils/            free test tokens for the testnet pool
│   ├── test/                      126 tests, unit and fork tests on Unichain Sepolia
│   ├── script/Chaser.s.sol        deploys the Reactive contract and the factory, and opens a vault, from config/
│   ├── mutation/                  mutation testing results and how to run it again
│   └── lib/                       forge-std, Uniswap v4 periphery, Reactive library (git submodules)
├── web/                           landing page and app (Next.js, wagmi, viem)
│   ├── src/app/                   pages: landing and /app
│   ├── src/components/            landing sections, pool chart, deposit, portfolio and proof tabs
│   ├── src/hooks/                 reads the pool, the vaults and their moves from the chain
│   ├── src/lib/                   contract ABIs, network config, Uniswap v4 math, transactions, security
│   ├── scripts/                   copies config/ into the app and builds the history of moves
│   └── tests/                     tests for the log reader, transactions and security headers
├── config/
│   ├── networks/                  addresses and parameters, one file per network
│   └── history/                   every vault creation and move on Unichain Sepolia, for the app
├── backtest/
│   ├── replay/                    Chaser's contracts on a Unichain mainnet fork, with real swaps
│   │   ├── test/                  the Foundry replay and its checks
│   │   └── fork/                  results and logs of the six runs
│   └── *.mjs                      download real swaps and a first study of the move rule
├── docs/
│   ├── reactive-economics.md      what watching a busy pool with Reactive costs, measured
│   └── assets/                    logo
└── .github/workflows/
    ├── ci.yml                     contracts and web checks on every pull request
    └── history.yml                refreshes config/history every six hours, so the app loads fast
```

## Tech stack

- **[Uniswap v4](https://docs.uniswap.org/contracts/v4/overview)**: the pool, PositionManager and Permit2.
- **[Reactive Network](https://dev.reactive.network)**: the contract that watches the pool and triggers the moves.
- **[Foundry](https://getfoundry.sh)**: build, tests and deployment.
- **[Next.js](https://nextjs.org)**, **[wagmi](https://wagmi.sh)** and **[viem](https://viem.sh)**: the web app.

## License

MIT. See `LICENSE`.
