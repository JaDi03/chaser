// Merges the swaps and the liquidity changes of one pool and window in chain order, and packs them as 96-byte records
// in hex chunks of 20,000 for the fork replay. Record: type (1 swap, 2 liquidity), block, timestamp, then
// sqrtPriceX96 or the sender, tickLower, tickUpper, active liquidity or liquidityDelta, salt.
// Usage: node backtest/replay/prepare-fork.mjs <window id> <pool id prefix>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const out = new URL('data/', import.meta.url)
const CHUNK = 20_000
const [id, prefix] = process.argv.slice(2)
const { windows } = JSON.parse(readFileSync(new URL('windows.json', root), 'utf8'))
const window = windows.find((w) => w.id === id)
// both arguments end up in file paths: only a known window and one of its pools are accepted
if (!window || !/^[0-9a-f]{8}$/.test(prefix ?? '') || !window.pools.some((p) => p.poolId.slice(2, 10) === prefix)) {
  console.error('Usage: prepare-fork.mjs <window id> <pool id prefix>')
  process.exit(1)
}
const meta = JSON.parse(readFileSync(new URL(`data/${id}/meta.json`, root), 'utf8'))
const toTime = (b) => Math.round(meta.fromTs + ((b - meta.from) * (meta.headTs - meta.fromTs)) / (meta.head - meta.from))
const lines = (file) => readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => l.split(','))

const steps = []
for (const r of lines(new URL(`data/${id}/swaps-${prefix}.csv`, root))) {
  steps.push({ type: 1, block: +r[0], log: +r[1], sqrt: BigInt(r[2]), amt: BigInt(r[3]) })
}
for (const r of lines(new URL(`liquidity-${id}-${prefix}.csv`, out))) {
  const delta = BigInt(r[5])
  if (delta === 0n) continue // a zero change only collects fees and leaves the pool as it was
  steps.push({ type: 2, block: +r[0], log: +r[1], sender: r[2], tl: +r[3], tu: +r[4], amt: delta, salt: r[6] })
}
steps.sort((a, b) => a.block - b.block || a.log - b.log)

const be = (buf, off, value, bytes) => {
  let v = BigInt.asUintN(bytes * 8, BigInt(value))
  for (let i = bytes - 1; i >= 0; i--) { buf[off + i] = Number(v & 0xffn); v >>= 8n }
}
mkdirSync(out, { recursive: true })
let chunks = 0
for (let c = 0; c < steps.length; c += CHUNK) {
  const part = steps.slice(c, c + CHUNK)
  const buf = Buffer.alloc(part.length * 96)
  part.forEach((s, i) => {
    const o = i * 96
    buf[o] = s.type
    be(buf, o + 1, s.block, 4)
    be(buf, o + 5, toTime(s.block), 4)
    if (s.type === 1) be(buf, o + 9, s.sqrt, 20)
    else {
      be(buf, o + 9, BigInt(s.sender), 20)
      be(buf, o + 29, s.tl, 3)
      be(buf, o + 32, s.tu, 3)
      be(buf, o + 51, BigInt(s.salt), 32)
    }
    be(buf, o + 35, s.amt, 16)
  })
  writeFileSync(new URL(`fork-${id}-${prefix}-${chunks}.hex`, out), buf.toString('hex'))
  chunks++
}
const swaps = steps.filter((s) => s.type === 1).length
writeFileSync(new URL(`fork-${id}-${prefix}.json`, out), JSON.stringify({ window: id, fromBlock: window.fromBlock, chunks, steps: steps.length, swaps, liquidity: steps.length - swaps }))
console.log(id, prefix, 'steps', steps.length, 'swaps', swaps, 'liquidity changes', steps.length - swaps, 'chunks', chunks)
