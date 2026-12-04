// Downloads every Uniswap v4 Swap event of one backtest window into backtest/data/<window>/.
// Usage: node backtest/fetch.mjs <window id>   (ids in backtest/windows.json)
// The RPC and the PoolManager come from config/networks/<network>.json; set RPC_URL to use another endpoint.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const here = new URL('.', import.meta.url)
const SWAP_TOPIC = '0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f'
// public Unichain and Base endpoints refuse eth_getLogs over more than 1000 blocks
const CHUNK = 1000
const WORKERS = 6

const id = process.argv[2]
const { windows } = JSON.parse(readFileSync(new URL('windows.json', here), 'utf8'))
const window = windows.find((w) => w.id === id)
if (!window) {
  console.error(`Unknown window "${id}". Known: ${windows.map((w) => w.id).join(', ')}`)
  process.exit(1)
}
const network = JSON.parse(readFileSync(new URL(`../config/networks/${window.network}.json`, here), 'utf8'))
const rpcUrl = process.env.RPC_URL || network.rpcUrl
const poolManager = network.uniswap.poolManager

// retries with backoff, then gives up: a missing chunk must stop the download, not leave a gap
async function rpc(method, params) {
  for (let wait = 500; ; wait *= 2) {
    try {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      })
      const body = await res.json()
      if (body.error) throw new Error(JSON.stringify(body.error))
      return body.result
    } catch (err) {
      if (wait > 64_000) throw err
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
}

const hex = (n) => '0x' + n.toString(16)
const int24 = (word) => Number(BigInt.asIntN(24, BigInt('0x' + word)))
const chainId = parseInt(await rpc('eth_chainId', []), 16)
if (chainId !== network.chainId) throw new Error(`RPC is chain ${chainId}, config says ${network.chainId}`)

const { fromBlock, toBlock } = window
const [first, last] = await Promise.all([
  rpc('eth_getBlockByNumber', [hex(fromBlock), false]),
  rpc('eth_getBlockByNumber', [hex(toBlock), false]),
])
const poolIds = window.pools.map((p) => p.poolId)
const rows = Object.fromEntries(poolIds.map((p) => [p, []]))
const starts = []
for (let b = fromBlock; b <= toBlock; b += CHUNK) starts.push(b)
let next = 0
let done = 0

await Promise.all(
  Array.from({ length: WORKERS }, async () => {
    while (next < starts.length) {
      const start = starts[next++]
      const logs = await rpc('eth_getLogs', [
        { fromBlock: hex(start), toBlock: hex(Math.min(toBlock, start + CHUNK - 1)), address: poolManager, topics: [SWAP_TOPIC, poolIds] },
      ])
      for (const log of logs) {
        // Swap data: amount0, amount1, sqrtPriceX96, liquidity, tick, fee
        const d = log.data.slice(2)
        rows[log.topics[1]].push([
          parseInt(log.blockNumber, 16),
          parseInt(log.logIndex, 16),
          BigInt('0x' + d.slice(128, 192)).toString(),
          BigInt('0x' + d.slice(192, 256)).toString(),
          int24(d.slice(256 + 58, 320)),
          parseInt(d.slice(320 + 58, 384), 16),
        ])
      }
      if (++done % 100 === 0) console.log(`chunks ${done} / ${starts.length}`)
    }
  }),
)

const dir = new URL(`data/${window.id}/`, here)
mkdirSync(dir, { recursive: true })
for (const poolId of poolIds) {
  const sorted = rows[poolId].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  writeFileSync(new URL(`swaps-${poolId.slice(2, 10)}.csv`, dir), sorted.map((r) => r.join(',')).join('\n'))
  console.log(poolId.slice(0, 10), sorted.length, 'swaps')
}
const meta = { from: fromBlock, head: toBlock, fromTs: parseInt(first.timestamp, 16), headTs: parseInt(last.timestamp, 16) }
writeFileSync(new URL('meta.json', dir), JSON.stringify(meta) + '\n')
