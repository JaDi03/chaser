// Builds the history index for one network: every VaultCreated, VaultMoved and pool Swap since the factory was deployed.
// Usage: pnpm history <network> [--full]   (network = a file name in config/networks without .json)
// An existing index is extended from its last block; --full reads everything again.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, decodeEventLog, http, parseAbiItem, toEventSelector } from "viem";
import { sanitizeNetwork } from "./sync-config.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(scriptDir, "..", "..");

// Public RPCs cap eth_getLogs at 1000 blocks and rate limit bursts, so ranges go one at a time
const LOG_WINDOW_BLOCKS = 900n;
const MAX_RETRIES = 12;
const PACE_MS = 250;
const CONFIRMATION_BLOCKS = 120n;

const VAULT_CREATED = parseAbiItem(
  "event VaultCreated(bytes32 indexed poolId, address indexed vault, address indexed owner, int24 tickLower, int24 tickUpper)"
);
const VAULT_MOVED = parseAbiItem(
  "event VaultMoved(bytes32 indexed poolId, address indexed vault, int24 tickLower, int24 tickUpper)"
);
const SWAP = parseAbiItem(
  "event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)"
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getLogsWithRetry(client, filter) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await client.request({ method: "eth_getLogs", params: [filter] });
    } catch (err) {
      if (attempt >= MAX_RETRIES) throw err;
      await sleep(1000 * 2 ** Math.min(attempt, 4));
    }
  }
}

function readPrevious(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

async function main() {
  const key = process.argv[2];
  if (!key || !/^[a-z0-9-]+$/.test(key)) {
    throw new Error("Usage: pnpm history <network>");
  }
  const raw = JSON.parse(readFileSync(path.join(repoDir, "config", "networks", `${key}.json`), "utf8"));
  const net = sanitizeNetwork(raw, key);
  const { factory, deployBlock, pool } = net.chaser;
  if (!factory || deployBlock === null || !pool) {
    throw new Error(`${key} has no deployed factory, deployBlock or pool`);
  }

  const client = createPublicClient({ transport: http(net.rpcUrl, { retryCount: 0 }) });
  // stop a couple of minutes behind the newest block, so a reorg or a lagging node cannot leave a wrong row behind
  const latest = await client.getBlockNumber();
  const toBlock = latest > CONFIRMATION_BLOCKS ? latest - CONFIRMATION_BLOCKS : 0n;
  const tip = await client.getBlock({ blockNumber: toBlock });
  const createdTopic = toEventSelector(VAULT_CREATED);
  const movedTopic = toEventSelector(VAULT_MOVED);
  const swapTopic = toEventSelector(SWAP);
  const factoryLc = factory.toLowerCase();
  const poolManagerLc = net.uniswap.poolManager.toLowerCase();

  const outFile = path.join(repoDir, "config", "history", `${key}.json`);
  const vaults = [];
  const moves = [];
  const priceByBlock = new Map();
  // an index of the same deployment is extended from its last block; --full or any mismatch rebuilds it
  let startBlock = BigInt(deployBlock);
  const previous = process.argv.includes("--full") ? null : readPrevious(outFile);
  if (
    previous &&
    previous.factory?.toLowerCase() === factoryLc &&
    previous.poolId?.toLowerCase() === pool.poolId.toLowerCase() &&
    previous.fromBlock === deployBlock &&
    Number.isInteger(previous.toBlock) &&
    previous.toBlock >= deployBlock &&
    Array.isArray(previous.vaults) &&
    Array.isArray(previous.moves) &&
    Array.isArray(previous.prices)
  ) {
    vaults.push(...previous.vaults);
    moves.push(...previous.moves);
    for (const row of previous.prices) priceByBlock.set(row[0], row);
    startBlock = BigInt(previous.toBlock) + 1n;
  }
  if (startBlock > toBlock) {
    console.log(`${key}: already up to block ${toBlock}`);
    return;
  }
  const total = Number((toBlock - startBlock) / LOG_WINDOW_BLOCKS) + 1;
  let done = 0;
  for (let from = startBlock; from <= toBlock; from += LOG_WINDOW_BLOCKS) {
    const to = from + LOG_WINDOW_BLOCKS - 1n > toBlock ? toBlock : from + LOG_WINDOW_BLOCKS - 1n;
    // every event read carries the pool id as its first indexed topic, so one request serves all of them
    const logs = await getLogsWithRetry(client, {
      address: [factory, net.uniswap.poolManager],
      topics: [[createdTopic, movedTopic, swapTopic], pool.poolId],
      fromBlock: `0x${from.toString(16)}`,
      toBlock: `0x${to.toString(16)}`,
    });
    for (const log of logs) {
      const blockNumber = Number(BigInt(log.blockNumber));
      const emitter = log.address.toLowerCase();
      if (log.topics[0] === createdTopic && emitter === factoryLc) {
        const { args } = decodeEventLog({ abi: [VAULT_CREATED], data: log.data, topics: log.topics });
        vaults.push([blockNumber, args.vault, args.owner]);
      } else if (log.topics[0] === movedTopic && emitter === factoryLc) {
        const { args } = decodeEventLog({ abi: [VAULT_MOVED], data: log.data, topics: log.topics });
        moves.push([blockNumber, args.vault, args.tickLower, args.tickUpper, log.transactionHash]);
      } else if (log.topics[0] === swapTopic && emitter === poolManagerLc) {
        const { args } = decodeEventLog({ abi: [SWAP], data: log.data, topics: log.topics });
        const abs1 = args.amount1 < 0n ? -args.amount1 : args.amount1;
        const prev = priceByBlock.get(blockNumber);
        const volume = (prev ? BigInt(prev[2]) : 0n) + abs1;
        priceByBlock.set(blockNumber, [blockNumber, args.tick, volume.toString()]);
      }
    }
    done++;
    await sleep(PACE_MS);
    if (done % 50 === 0 || done === total) process.stderr.write(`${done}/${total} ranges\n`);
  }

  vaults.sort((a, b) => a[0] - b[0]);
  moves.sort((a, b) => a[0] - b[0]);
  const prices = Array.from(priceByBlock.values()).sort((a, b) => a[0] - b[0]);
  const header = {
    network: key,
    factory,
    poolId: pool.poolId,
    fromBlock: deployBlock,
    toBlock: Number(toBlock),
    toBlockTimestamp: Number(tip.timestamp),
  };
  const rows = (list) => list.map((row) => `\n    ${JSON.stringify(row)}`).join(",");
  const body = [
    "{",
    ...Object.entries(header).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`),
    `  "vaults": [${rows(vaults)}\n  ],`,
    `  "moves": [${rows(moves)}\n  ],`,
    `  "prices": [${rows(prices)}\n  ]`,
    "}",
    "",
  ].join("\n");
  mkdirSync(path.dirname(outFile), { recursive: true });
  writeFileSync(outFile, body, "utf8");
  console.log(`${key}: ${vaults.length} vaults, ${moves.length} moves, ${prices.length} price points up to block ${toBlock}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
