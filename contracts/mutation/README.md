# Mutation testing

Mutation testing changes the contracts one small piece at a time (a `<` becomes `<=`, a `||` becomes `&&`, a line
is removed) and runs the whole test suite against each change. A change that makes a test fail is "killed": the
tests notice it. A change that passes every test "survives": either the tests miss something, or the change does
not alter what the contract does.

These are the results of `forge test --mutate` (Foundry 1.9.0) on the three contracts in `contracts/src`, which have
not changed since they were deployed.

| Contract | Mutants | Killed | Survived | Did not compile | Score | Raw output |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| ChaserReactive | 392 | 347 | 24 | 21 | 93.5% | [`ChaserReactive.json`](ChaserReactive.json) |
| ChaserFactory | 293 | 227 | 25 | 41 | 90.1% | [`ChaserFactory.json`](ChaserFactory.json) |
| ChaserVault | 440 | 356 | 30 | 54 | 92.2% | [`ChaserVault.json`](ChaserVault.json) |
| Total | 1,125 | 930 | 79 | 116 | 92.2% | |

The score is killed divided by killed plus survived. Each JSON file lists every surviving mutant with its line.

## The mutants that survive

Every survivor was read against the code. They do not change what the contract does, for example:

- An unsigned value compared with zero: `x == 0` and `x <= 0` are the same for an address or a `uint`.
- `i++` and `++i` on their own, or `i < n` and `i != n` in a loop that only counts up.
- `A || B` turned into `A != B` where A and B can never both be true, such as "below the minimum" and "above the
  maximum".
- A counter that can never pass its cap, so `==` and `>=` give the same result.

One Factory survivor did change behavior: `tickLower <= minUsableTick` at `ChaserFactory.sol:135` gives a different
error at the lowest usable tick. The test `test_rangeAtTheLowestUsableTickIsTooSmall`
(`contracts/test/ChaserFactory.t.sol:312`) was added after the run and kills it.

## Run it again

The fork tests read Unichain Sepolia at block 68,778,100. `forge test --mutate` copies only `contracts/` to a
temporary folder, so it cannot read `../config`, and a public RPC that fails a request makes a mutant look killed.
Run it against a local fork node instead:

```bash
anvil --fork-url https://sepolia.unichain.org --fork-block-number 68778100
```

In a second terminal, from `contracts/`, pass the network config with the local node as its `rpcUrl` (this uses
[jq](https://jqlang.org)), then mutate one contract at a time:

```bash
export CHASER_CONFIG_JSON="$(jq '.rpcUrl = "http://127.0.0.1:8545"' ../config/networks/unichain-sepolia.json)"
forge test --mutate src/ChaserVault.sol --mutation-jobs 4
```

Each contract takes 40 to 61 minutes with 4 jobs. `contracts/test/utils/ForkBase.sol:58-62` reads
`CHASER_CONFIG_JSON` when it is set.
