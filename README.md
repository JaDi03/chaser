<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
  <img src="docs/assets/logo.svg" width="88" alt="Chaser logo">
</picture>

# Chaser

**Keeps your Uniswap v4 liquidity near the price, with nobody watching it.**

[**Live app**](https://chaser-beta.vercel.app/app) ·
[**Demo video**](https://x.com/_Ja_V1/status/2129168234419306734) ·
[**Website**](https://chaser-beta.vercel.app) ·
[For judges](#for-judges) ·
[Proof it runs](#proof-it-runs) ·
[Reactive Network](#how-reactive-network-is-used) ·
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

Chaser is for anyone who wants to provide liquidity on Uniswap v4 without monitoring ranges by hand or trusting an
off-chain bot. Driven autonomously by **Reactive Network**, a shared Reactive contract on Lasna tracks every swap of
the pool across chains, and when a confirmed trend leaves a position behind, triggers the owner's personal vault on
Unichain to shift its remaining token into a single-sided range right beside spot so pullbacks earn again, without
swapping a single token. Built for the Reactive Omni Buildathon, track **Set It and Forget It**.

Replayed on a copy of Unichain mainnet through 507,443 real swaps of the USDC/HYPE pool, the same contract code as
the testnet deployment kept the position earning when the market trended — **+451 USD** in a rising period and
**+1,350 USD** in a falling one — while losing **-780 USD** in a swinging period where price reversed across the
960-tick band, compared with the exact same position left alone
([all three periods](#run-on-real-market-history)).

Try it now with no install at [chaser-beta.vercel.app/app](https://chaser-beta.vercel.app/app): connect a wallet on
Unichain Sepolia, mint free test tokens, create a vault, and push the price with the test swap buttons to watch
Reactive move your range live — or watch the full walkthrough in the
[demo video on X](https://x.com/_Ja_V1/status/2129168234419306734).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.svg">
    <img src="docs/assets/architecture-light.svg" alt="Architecture: Uniswap v4 pool swaps on Unichain Sepolia reach ChaserReactive on Reactive Lasna, which sends rebalance callbacks through the Reactive CallbackProxy to each ChaserVault; vault events return to ChaserFactory" width="100%">
  </picture>
</p>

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
| Execution | [Proof it runs](#proof-it-runs): [demo video](https://x.com/_Ja_V1/status/2129168234419306734), end-to-end explorer links (Unichain origin swap, Lasna `react()`, and Unichain vault callbacks), 26 moves on chain up and down across six vaults (up to 2026-12-03), plus a live testnet app where you can trigger a move yourself. |
| Integration | [How Reactive Network is used](#how-reactive-network-is-used): `ChaserReactive` (`reactive-lib-omni`) keeps each vault's range and timer as local state, tracks all vaults through one factory subscription, dynamically subscribes/unsubscribes pool swaps, filters irrelevant logs with no-revert early returns, batches up to 8 callbacks per reaction, retries dropped callbacks after `pendingTimeout`, and gates every vault move through the CallbackProxy. Measured watching cost (0.07 to 0.36 USD a day per pool): [`docs/reactive-economics.md`](docs/reactive-economics.md). |
| Usefulness | [The problem](#the-problem), [Run on real market history](#run-on-real-market-history) (the same contract code replayed across 507,443 real mainnet swaps: +451 and +1,350 USD over the same position left alone in the two trends, and -780 USD in the swinging period), and [Safety, in the code](#safety-in-the-code). Live app: [chaser-beta.vercel.app/app](https://chaser-beta.vercel.app/app). |
| Craft | `forge test` (126 tests, including fork tests against the official Uniswap v4 deployment on Unichain Sepolia), 930 of 1,009 mutants killed with every survivor explained ([`contracts/mutation/`](contracts/mutation/README.md)), and CI on every pull request. See [Try it locally](#try-it-locally). |

## Proof it runs

Watch a full live testnet move in the [demo video](https://x.com/_Ja_V1/status/2129168234419306734), or inspect the
on-chain deployment directly below.

Deployed on Unichain Sepolia (chain 1301), watched from Reactive Lasna (chain 5318007). Testnet deployment; the
contracts have not had an external audit yet.

| Contract | Address |
| --- | --- |
| ChaserFactory (Unichain Sepolia) | [`0x2588abA4D7a3cA6c705631c8Bc4BaF8C948b994C`](https://sepolia.uniscan.xyz/address/0x2588abA4D7a3cA6c705631c8Bc4BaF8C948b994C) |
| ChaserReactive (Lasna) | [`0xE636cF064317A72b080065C0A54774c0b4197D9e`](https://lasna.reactscan.net/address/0xE636cF064317A72b080065C0A54774c0b4197D9e) |
| Example ChaserVault (Unichain Sepolia) | [`0x99b363F2266039dE15e8Ea89a7B9ee996aC649C7`](https://sepolia.uniscan.xyz/address/0x99b363F2266039dE15e8Ea89a7B9ee996aC649C7) |
| Test pool (CTA/CTB, 0.30%) | pool id `0x1fc7cf63ceb382ed71e73b57ec4fb18485a8485ef76f397083d3d579fe99fbf1` |

Every contract is source-verified with an exact match (Uniscan and Blockscout on Unichain, Reactscan on Lasna, and
Sourcify), so the code behind each link above can be read and compared with this repository.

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
   deposit cannot set the range (`:126-130`), and a deposit below `minLiquidity` reverts, so dust vaults cannot fill a
   pool's slots (`:145`). Creation also funds the vault's own callback reserve, 0.002 ETH in this deployment, spent
   only on Reactive callback fees and not returned on withdraw (`:110-112`, `:124`, `:166`). A move on Unichain
   Sepolia used about 0.00000074 ETH of it; even at the 1,000,000-gas callback ceiling
   (`config/networks/unichain-sepolia.json:53`) and an illustrative 0.01 gwei L2 gas price, a move would cost at most
   0.00001 ETH (hundreds of moves per 0.002 ETH reserve, though mainnet gas varies). Anyone can top up a vault's
   reserve with the callback proxy's `depositTo(vault)` ([`docs/reactive-economics.md`](docs/reactive-economics.md)).
   If a vault's reserve runs dry, Reactive stops delivering callbacks to it until topped up; the owner can still
   withdraw directly at any time.
2. The Reactive contract on Lasna receives every swap of the pool and every vault event from the factory, so it knows
   each vault's range without reading the destination chain (`contracts/src/ChaserReactive.sol:116`, `:159`, `:280`).
3. When a swap pushes the price one full range width past an edge, `ChaserReactive` starts a timer; on the first
   subsequent swap after the confirmation window has passed with the price still past that line, it sends a callback
   to that vault (`contracts/src/ChaserReactive.sol:204-234`).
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

`contracts/src/ChaserReactive.sol:217`: the price has to stay past that line for `confirmSeconds`, set per deployment:
60 seconds on this testnet so a demo move takes a minute, and 900 seconds planned for mainnet. Because Reactive is
event-driven (there is no wall-clock cron), the timer is checked when another swap arrives after `confirmSeconds` — on
a busy pool that happens within seconds, and on a quiet testnet pool a second test swap triggers the check. A single
large swap that pushes the price for one block cannot trigger a move.

## How Reactive Network is used

The automation depends on Reactive: without it the vaults never move. `contracts/src/ChaserReactive.sol` extends
`AbstractReactive` (`reactive-lib-omni`) on Lasna and does the work a keeper bot would otherwise do without a server,
while `contracts/src/ChaserVault.sol` extends `AbstractCallback` on Unichain:

- **It keeps the state itself.** Each vault's range, whether it is paused, when the price crossed its line and
  whether a move is pending live in the Reactive contract (`contracts/src/ChaserReactive.sol:14-24`), so `react()`
  decides without reading Unichain (`:159-236`).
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
- **Ignored events never pay for a revert.** `react()` drops any log that is not this pool's swap or one of its
  vault events with an early `return`, never a revert (`contracts/src/ChaserReactive.sol:160-170`).
- **Watching is cheap and shared.** One reaction to a swap that changes nothing costs about 0.0000214 USD, so
  watching a busy mainnet pool costs 0.07 to 0.36 USD a day for the whole pool. Each user funds their own vault's
  callback reserve on Unichain (`depositTo(vault)`), while `ChaserReactive`'s REACT balance on Lasna pays for watching
  the pool — one shared cost across every vault on it. Today the operator funds that REACT balance, and anyone can top
  it up permissionlessly (on mainnet, a small sponsor or community reserve covers the ~0.07–0.36 USD/day pool cost).
  If that REACT balance runs out, Reactive pauses delivery until topped up, while every vault remains withdrawable by
  its owner on Unichain. Measurements and design choices: [`docs/reactive-economics.md`](docs/reactive-economics.md).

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
- **Every fee stays the owner's.** Burning the old position collects its fees in both tokens. The token being moved
  goes into the new range with its fees; the fees earned in the other token stay in the vault and leave with
  `withdraw` (`contracts/src/ChaserVault.sol:200-203`, `:278-281`, `:285-289`).
- **Each vault has a single owner.** Funds are never pooled with other users, and only that owner can withdraw.

Where the new range sits: right beside the price, on the side the price came from, holding the token the position
already has. The first pullback brings the price straight back into it and it earns again, without the vault having
sold at the low or paid for a swap.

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
- The Reactive contract has an owner, who can pause or resume the automation of the whole pool and withdraw the REACT
  that pays for watching (`contracts/src/ChaserReactive.sol:121-148`). `forget(vault)` is a recovery escape hatch to
  stop watching a vault if its closing event was ever missed (for example if the Reactive contract ran into debt); it
  never touches the vault or its funds, and the owner can always withdraw directly (`:135-139`). None of these reach
  a vault's funds, and each owner can always withdraw.
- **Current scope (ERC-20/ERC-20, hookless pools only):** Vaults reject native ETH pools (such as ETH/USDC) and
  hooked pools at creation (`contracts/src/ChaserVault.sol:106-110`); wrapped ETH (WETH) pairs are supported.
- The work is bounded: a pool takes at most `maxVaults` vaults (30 in this deployment, capped at `MAX_VAULTS_LIMIT = 50`
  per pool in `contracts/src/ChaserReactive.sol:47`, `:243`; extra capacity scales by deploying another instance pair
  for the pool), each needs a minimum deposit (`contracts/src/ChaserFactory.sol:145`), one reaction asks for at most 8
  callbacks (`contracts/src/ChaserReactive.sol:49`, `:220`), and the contract stops receiving the pool's swaps when its
  last vault closes (`:263-281`).

## Run on real market history

To see what Chaser's contracts do with real prices, the same code, with the settings of the testnet deployment
(960-tick range, 60-second confirmation), was deployed on a local copy of Unichain mainnet (a fork) and run
through three real 14-day periods of the USDC/HYPE pool. Every swap of each period was replayed in order, every
liquidity change that other providers made was made again, and the pool matched the recorded price and liquidity at
every one of the 507,443 swaps. The real `ChaserReactive` decided when to move, and the real `ChaserVault` moved
against the real pool and the real Uniswap v4 `PositionManager`. Reactive Network itself does not run inside a fork,
so a stand-in for its system contract handed each swap to `ChaserReactive` and delivered the callbacks it asked for.
A second vault with the same deposit stayed paused, as the position left alone.

Chaser is for someone choosing to provide liquidity on Uniswap v4, so the comparison is opening that same position
with Chaser versus leaving it untouched. "Left alone" and "With Chaser" are the gain or loss against the same
deposit, with the 960-tick range of the deployed contracts:

| Period | HYPE price | Moves | Deposit (USD) | Left alone | With Chaser | Chaser adds |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Rising, 2026-08-13 to 08-27 | 56.00 to 82.23 | 3 | 9,832 | +259 (+2.6%) | +710 (+7.2%) | +451 |
| Falling, 2026-11-11 to 11-25 | 73.44 to 57.05 | 2 | 9,848 | -1,753 (-17.8%) | -404 (-4.1%) | +1,350 |
| Swinging, 2026-02-21 to 03-07 | 30.33 to 31.01 | 2 | 9,988 | +571 (+5.7%) | -210 (-2.1%) | -780 |

Every value includes the fees each position earned (rounded to whole dollars from unrounded totals, so "Chaser adds"
can differ by 1 USD from the rounded columns). Not included: Reactive's fee for watching the pool, 2.82, 5.09 and
2.94 USD in the rising, falling and swinging periods, shared by every vault of the pool, and the gas of the moves,
which a vault pays from its own reserve.

In the two trends the position left alone ended out of range and stopped earning, while Chaser kept its tokens next
to the price. In the falling period, most of the +1,350 USD advantage came from inventory effect rather than swap fees
alone: placing the single-sided HYPE band just above spot sold part of the token into bounces on the way down instead
of holding all of it idle out of range. In the swinging period the price moved back and forth by more than a range
width, triggering moves at each reversal and ending below the static position. Range width is configured per pool at
deployment: in a follow-up check with a wider 1,440-tick band on the same three periods, Chaser added +478 and +510 USD
in the trends and matched the static position in the swinging period (a setting worth testing across more pairs). Note
that the fork replay ran with the 60-second testnet confirmation; `backtest/replay/test/Replay.t.sol` checks the
trigger separately at 30, 60, and the 900-second window planned for mainnet.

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
vault, push the price past the trigger line with the test swap buttons, wait 60 seconds and send one more swap (so
Reactive sees the confirmation window has elapsed), and watch your own vault's range move on the chart.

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
│   └── assets/                    logo and architecture diagram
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
