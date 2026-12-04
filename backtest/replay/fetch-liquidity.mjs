// Downloads every Uniswap v4 ModifyLiquidity event of one pool in one backtest window, so the replay can add and remove
// the other providers' liquidity at the moment it really changed.
// Usage: node backtest/replay/fetch-liquidity.mjs <window id> <pool id prefix, 8 hex chars>
// The RPC and the PoolManager come from config/networks/<network>.json; set RPC_URL to use another endpoint.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const here = new URL('.', import.meta.url)
// keccak256("ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)")
const TOPIC = '0xf208f4912782fd25c7f114ca3723a2d5dd6f3bcc3ac8db5af63baa85f711d5ec'
// public Unichain and Base endpoints refuse eth_getLogs over more than 1000 blocks
const CHUNK = 1000
const WORKERS = 4

const [id, prefix] = process.argv.slice(2)
const { windows } = JSON.parse(readFileSync(new URL('../windows.json', here), 'utf8'))
const window = windows.find((w) => w.id === id)
const pool = window?.pools.find((p) => p.poolId.slice(2, 10) === prefix)
if (!window || !pool) {
  console.error('Usage: fetch-liquidity.mjs <window id> <pool id prefix>')
  process.exit(1)
}
const network = JSON.parse(readFileSync(new URL(`../../config/networks/${window.network}.json`, here), 'utf8'))
const rpcUrl = process.env.RPC_URL || network.rpcUrl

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

const rows = []
const starts = []
for (let b = window.fromBlock; b <= window.toBlock; b += CHUNK) starts.push(b)
let next = 0
let done = 0
await Promise.all(
  Array.from({ length: WORKERS }, async () => {
    while (next < starts.length) {
      const start = starts[next++]
      const logs = await rpc('eth_getLogs', [
        {
          fromBlock: hex(start),
          toBlock: hex(Math.min(window.toBlock, start + CHUNK - 1)),
          address: network.uniswap.poolManager,
          topics: [TOPIC, pool.poolId],
        },
      ])
      for (const log of logs) {
        // data: tickLower, tickUpper, liquidityDelta, salt; topics: id, sender
        const d = log.data.slice(2)
        rows.push([
          parseInt(log.blockNumber, 16),
          parseInt(log.logIndex, 16),
          '0x' + log.topics[2].slice(26),
          int24(d.slice(58, 64)),
          int24(d.slice(64 + 58, 128)),
          BigInt.asIntN(256, BigInt('0x' + d.slice(128, 192))).toString(),
          '0x' + d.slice(192, 256),
          log.transactionHash,
        ])
      }
      if (++done % 200 === 0) console.log(`chunks ${done} / ${starts.length}`)
    }
  }),
)
rows.sort((a, b) => a[0] - b[0] || a[1] - b[1])
const dir = new URL(`data/`, here)
mkdirSync(dir, { recursive: true })
writeFileSync(new URL(`liquidity-${window.id}-${prefix}.csv`, dir), rows.map((r) => r.join(',')).join('\n'))
console.log(window.id, prefix, rows.length, 'liquidity changes')
