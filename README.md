# Chaser

[![CI](https://github.com/JaDi03/chaser/actions/workflows/ci.yml/badge.svg)](https://github.com/JaDi03/chaser/actions/workflows/ci.yml)

Chaser keeps a Uniswap v4 liquidity position near the price without anyone watching it. A Reactive contract follows
every swap of the pool, and when a trend has clearly left the position behind, the owner's vault moves its liquidity
next to the price. The move never swaps tokens. Built for the Reactive Omni Buildathon, track **Set It and Forget It**.

## For judges

| Criterion | Where to check it |
| --- | --- |
| Execution | [Proof it runs](#proof-it-runs): a swap on Unichain, the `react()` on Lasna and the vault callbacks, linked to the explorers. Nineteen moves so far, up and down. |
| Integration | [How Reactive Network is used](#how-reactive-network-is-used): the Reactive contract keeps each vault's range and confirmation timer as state and is the only thing that can move a vault. |
| Usefulness | [The problem](#the-problem) and [Why the move never swaps](#why-the-move-never-swaps): no keeper, no swap to sandwich, no swap fee or price impact, and the tradeoff stated. |
| Craft | `forge test` (126 tests, fork tests on the real Uniswap v4 deployment) and CI on every pull request. See [Try it locally](#try-it-locally). |

## Proof it runs

Deployed on Unichain Sepolia (chain 1301), watched from Reactive Lasna (chain 5318007).

| Contract | Address |
| --- | --- |
| ChaserFactory (Unichain Sepolia) | [`0x2588abA4D7a3cA6c705631c8Bc4BaF8C948b994C`](https://sepolia.uniscan.xyz/address/0x2588abA4D7a3cA6c705631c8Bc4BaF8C948b994C) |
| ChaserReactive (Lasna) | `0xE636cF064317A72b080065C0A54774c0b4197D9e` |
| Test pool (CTA/CTB, 0.30%) | pool id `0x1fc7cf63ceb382ed71e73b57ec4fb18485a8485ef76f397083d3d579fe99fbf1` |

Nineteen vault moves have happened on chain so far, up and down, across five vaults. One of them, end to end:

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

## How it works

1. The owner creates a personal vault through the factory and deposits both tokens. The vault opens a range around
   the current price (`contracts/src/ChaserFactory.sol:115`).
2. The Reactive contract on Lasna receives every swap of the pool and every vault event from the factory, so it knows
   each vault's range without reading the destination chain (`contracts/src/ChaserReactive.sol:116`, `:159`, `:280`).
3. When the price has gone one full range width past an edge and stayed there for the confirmation window, it sends a
   callback to that vault (`contracts/src/ChaserReactive.sol:204-234`).
4. The vault checks the rule again against the live pool price and, if it still holds, removes its liquidity and
   opens a range of the same width right next to the price (`contracts/src/ChaserVault.sol:160-220`).
5. The owner can pause the automation or withdraw everything at any time, with or without Reactive
   (`contracts/src/ChaserVault.sol:225`).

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
- **No selling at the bottom.** A swap-based rebalancer sells the token that just fell, near the low, to recenter.
  Chaser keeps it and offers it back to the market just above the price, earning fees on the way up if the price
  recovers.
- **No keeper.** The trigger runs inside the Reactive contract, driven by the pool's own swap events. No server,
  scheduled job or private key is needed to move the vaults.
- **One vault per owner.** Funds are never pooled with other users. Only the owner can withdraw.

The tradeoff, stated plainly: in a straight trend with no pullback, the new range sits on the far side of the price
and earns nothing until the price comes back into it. A rebalancer that swaps back to the center would stay in range
there, at the cost of the swap fees, the price impact and the trade exposure above.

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

On the landing page, **Launch App** opens `/app`. Without a wallet you can see the live pool, the vaults on it, every
move marked on the chart and the on-chain proof. With a wallet on Unichain Sepolia you can get the free test tokens,
create a vault, push the price with the test swap buttons and watch the vault move.

To check the web build the way CI does: `pnpm lint && pnpm typecheck && pnpm test && pnpm build` inside `web/`.

## How Reactive Network is used

The automation depends on Reactive: without it the vaults never move.

- `contracts/src/ChaserReactive.sol` is deployed on Lasna. It subscribes once to the factory's events for the pool
  and, while at least one vault is active, to the pool's swaps on Unichain Sepolia (`:116`, `:280`).
- Its `react()` keeps each vault's range and confirmation timer as state and asks for callbacks through the system
  contract (`:159-236`).
- `contracts/src/ChaserVault.sol` is a Reactive callback contract: `rebalance()` accepts calls only from the callback
  proxy on behalf of this Reactive contract (`:160-165`).

## Project structure

```
contracts/   Solidity contracts, Foundry tests and the deploy script
web/         Landing page and app (Next.js)
config/      Addresses and parameters for each network, one file per network
```

## Tech stack

- **[Uniswap v4](https://docs.uniswap.org/contracts/v4/overview)**: the pool, PositionManager and Permit2.
- **[Reactive Network](https://dev.reactive.network)**: the contract that watches the pool and triggers the moves.
- **[Foundry](https://getfoundry.sh)**: build, tests and deployment.
- **[Next.js](https://nextjs.org)**, **[wagmi](https://wagmi.sh)** and **[viem](https://viem.sh)**: the web app.

## License

MIT. See `LICENSE`.
