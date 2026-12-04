// Turns the fork replay results (fork/*.json) into USD at the window's last price, and compares the Chaser vault
// with the same deposit left alone in a vault (control) and with the deposit simply held (HODL).
// The start price is read from the chain at the fork block. Usage: node backtest/replay/fork-value.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const here = new URL('.', import.meta.url)
const root = new URL('../', import.meta.url)
const { windows } = JSON.parse(readFileSync(new URL('windows.json', root), 'utf8'))
const Q96 = 2n ** 96n
const price = (sqrt) => Number((BigInt(sqrt) * BigInt(sqrt) * 10n ** 18n) / (Q96 * Q96)) / 1e18 // token1 per token0, raw units

async function startSqrt(window, poolId) {
  const net = JSON.parse(readFileSync(new URL(`../../config/networks/${window.network}.json`, here), 'utf8'))
  // StateView.getSlot0(bytes32) at the fork block
  const res = await fetch(net.rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: net.uniswap.stateView, data: '0xc815641c' + poolId.slice(2) }, '0x' + window.fromBlock.toString(16)] }),
  })
  return BigInt('0x' + (await res.json()).result.slice(2, 66))
}

const rows = []
for (const f of readdirSync(new URL('fork/', here)).filter((n) => n.endsWith('.json') && !n.includes('pilot') && n !== 'summary.json')) {
  const r = JSON.parse(readFileSync(new URL(`fork/${f}`, here), 'utf8').trim())
  const [id, prefix] = r.window.split('-')
  const window = windows.find((w) => w.id === id)
  const pool = window.pools.find((p) => p.poolId.slice(2, 10) === prefix)
  const d0 = 10 ** pool.decimals0
  const pEnd = price(r.sqrtEnd)
  const pStart = price(await startSqrt(window, pool.poolId))
  // token0 is the USD stablecoin: token1 is worth amount1 / price token0 units
  const usdAt = (a0, a1, p) => (Number(a0) + Number(a1) / p) / d0
  const deposit = usdAt(r.deposit0, r.deposit1, pStart)
  const chaser = usdAt(r.chaser0, r.chaser1, pEnd)
  const control = usdAt(r.control0, r.control1, pEnd)
  const hodl = usdAt(r.deposit0, r.deposit1, pEnd)
  rows.push({ file: f, window: id, width: r.width, moves: r.moves, swaps: r.swaps, depositUsd: deposit, chaserUsd: chaser, controlUsd: control, hodlUsd: hodl,
    chaserVsControlUsd: chaser - control, chaserVsHodlUsd: chaser - hodl, controlVsHodlUsd: control - hodl,
    priceMisses: r.priceMisses, liquidityMisses: r.liquidityMisses, liquidityFailures: r.liquidityFailures })
}
writeFileSync(new URL('fork/summary.json', here), JSON.stringify(rows, null, 1))
const f = (n) => n.toFixed(0).padStart(7)
for (const r of rows) console.log(`${r.file.padEnd(36)} moves ${r.moves} | deposit ${f(r.depositUsd)} | chaser ${f(r.chaserUsd)} control ${f(r.controlUsd)} hodl ${f(r.hodlUsd)} | chaser-control ${f(r.chaserVsControlUsd)} chaser-hodl ${f(r.chaserVsHodlUsd)} | misses ${r.priceMisses}/${r.liquidityMisses}/${r.liquidityFailures}`)
