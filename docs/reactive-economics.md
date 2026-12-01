# Watching a busy pool with Reactive: what it costs and how to keep it low

A reactive contract that listens to a Uniswap pool pays for one `react()` every time anybody swaps there, whether or
not anything happens. On a busy pool that is thousands of reactions a day. This page shows what that cost was when we
measured it for Chaser, and the four choices that keep it small. They apply to any reactive contract that listens to
frequent events, not only to Chaser.

## What one reaction costs

Measured on Reactive Lasna in November 2026, with a gas price of 100 gwei (Lasna and Reactive mainnet both reported
100 gwei on 2026-12-01):

| Reaction | Gas used | Charged |
|---|---:|---:|
| A pool swap that changes nothing | 79,592 | 0.0117685 REACT |
| A swap that asks one vault to move | 120,035 | |
| A swap that asks five vaults to move, in one reaction ([tx](https://lasna.reactscan.net/tx/0x6a4c74cdd9a4392684ef3877471f1e5ac19d28360a9d1e8dd98d37aa23fe6f30)) | 186,614 | 0.0224688 REACT |

The charge works out to the gas used plus about 38,000, times the gas price. Each extra callback in the same reaction
added about 21,400 gas, so batching the requests of several users into one reaction is much cheaper than one reaction
each.

At the REACT price of 2026-11-25 (0.00181637 USD), the reaction to a swap that changes nothing costs 0.0000214 USD.

## What that means on a real pool

Swaps per day on Uniswap v4 mainnet pools, counted from the swaps in [`backtest/`](../backtest/README.md):

| Pool | Swaps per day | Watching cost per day |
|---|---:|---:|
| Unichain USDC/HYPE 0.05%, falling market | 17,011 | 0.36 USD |
| Unichain ETH/USDC 0.05%, sideways market | 16,560 | 0.35 USD |
| Base ETH/USDC 0.05% | 9,353 | 0.20 USD |
| Unichain ETH/USDT0 0.05%, rising market | 3,302 | 0.07 USD |

So watching one busy pool costs somewhere between 7 and 36 cents a day. That is small next to what a position of
10,000 USD earns, and large next to what a position of 50 USD earns. The design question is who pays it, and how
often.

## 1. One reactive contract per pool, shared by every user

Chaser deploys one reactive contract per pool. Every vault on that pool is a row in its list, so a swap is paid for
once, however many users there are. One reactive contract per user would multiply the same cost by the number of
users, for reactions that all read the same swap.

The loop over users inside `react()` is capped twice, so a pool with many vaults never runs out of gas:

```solidity
if (_active.length >= maxVaults || width <= 0 || width > MAX_TRIGGER_TICKS) {
```

```solidity
if (asked == MAX_CALLBACKS_PER_REACT) continue;
```

`contracts/src/ChaserReactive.sol`: a pool accepts at most `maxVaults` vaults (50 at most), and one reaction asks for
at most 8 callbacks. Vaults left over keep their place and are asked on the next swap.

## 2. Listen to the pool only while someone needs it

The contract subscribes once to the factory's events for its pool (a vault was created, moved, paused or closed).
Those are rare. The pool's swaps, which are not, are subscribed only while at least one vault is active:

```solidity
function _syncSwaps() internal {
    bool want = !paused && _active.length > 0;
    if (want == swapsSubscribed) return;
    swapsSubscribed = want;
    if (want) SYSTEM.subscribe(chainId, poolManager, SWAP_TOPIC, poolId, REACTIVE_IGNORE, REACTIVE_IGNORE);
    else SYSTEM.unsubscribe(chainId, poolManager, SWAP_TOPIC, poolId, REACTIVE_IGNORE, REACTIVE_IGNORE);
}
```

`contracts/src/ChaserReactive.sol`: when the last vault closes, the contract stops listening to the pool, and it
starts again with the next vault. An empty pool costs nothing to watch.

## 3. Each user pays for their own callbacks

The callback that moves a position runs on the destination chain and is paid from a reserve at Reactive's callback
proxy. In Chaser that reserve belongs to each vault, and the user funds it when the vault is created:

```solidity
if (msg.value != p.reserveWei) revert WrongReserve();
```

```solidity
if (msg.value > 0) ICallbackReserve(address(callbackProxy)).depositTo{value: msg.value}(vault);
```

`contracts/src/ChaserFactory.sol`: a user who never moves pays nothing more, and a user who moves often spends only
their own reserve. On Unichain Sepolia a move took about 0.00000074 ETH from it. Anyone can top a vault up later with
the proxy's `depositTo(vault)`. What stays with the operator is the watching cost of point 1, paid once per pool.

## 4. Never revert to ignore an event

A reaction that reverts is still charged in full ([Reactive docs, Economy](https://dev.reactive.network/economy)).
Events the contract does not care about end with a plain `return`:

```solidity
if (log_.chainId != chainId) return;
```

`contracts/src/ChaserReactive.sol`: logs from another chain, another pool or an unknown emitter are dropped for the
price of reading them.

## Check your own idea before mainnet

1. Count the events your contract will react to per day. For a pool, `backtest/fetch.mjs` downloads every swap of a
   block range (in steps of 1,000 blocks, the limit of the public Unichain and Base endpoints).
2. Multiply by the charge per reaction: gas used plus about 38,000, times the gas price, times the REACT price.
3. Compare with what one reaction is worth to your users, and decide who pays: one shared contract per source, or one
   per user.

For Chaser the comparison was a trend that earned a 10,000 USD position between 124 and 436 USD over 14 days on one
pool, against 1 to 5 USD of watching for the same pool and days. With a 1,000 USD position the gain falls tenfold and
the watching cost does not, which is why the cost is shared by every vault on the pool.
