// Replays real Uniswap v4 swaps through Chaser's move rule and compares it with the same position left alone.
// Reads backtest/data/<window>/ (written by fetch.mjs) and writes backtest/results.json.
// Usage: node backtest/simulate.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const here = new URL('.', import.meta.url)
const read = (path) => readFileSync(new URL(path, here), 'utf8')

const CAPITAL_USD = 10_000
// a move costs well under one cent on Unichain mainnet; 0.05 USD keeps the model on the safe side
const MOVE_COST_USD = 0.05
const Q96 = 2 ** 96
const NATIVE = '0x0000000000000000000000000000000000000000'

// every pool swap costs one react() on Reactive: 0.0117685 REACT measured on Lasna, at the REACT price of that day
const WATCH = { reactPerSwap: 0.0117685, reactUsd: 0.00181637, priceDate: '2026-11-25' }
WATCH.usdPerSwap = WATCH.reactPerSwap * WATCH.reactUsd

const RULES = {
  chaser: { width: 0.1, k: 1, delaySeconds: 3, about: 'Published rule: 10% range, move once the price is one range width past the edge' },
  closer: { width: 0.1, k: 0.25, delaySeconds: 3, about: 'Same range, move at a quarter width past the edge' },
  chase: { width: 0.05, k: 0, delaySeconds: 3, about: 'Narrow range that follows the price as soon as it leaves' },
  centered: {
    width: 0.1,
    k: 1,
    delaySeconds: 3,
    recenter: true,
    about: 'Same rule as chaser, but each move swaps into a range centered on the price (pool fee and price impact paid)',
  },
}

// Swap through the pool's active liquidity L, constant within the step, after the pool fee on the input.
// Returns the amount out and assumes arbitrage brings the price back before the next swap.
function swapOut(s, L, amountIn, zeroForOne, lpFee) {
  const inAfterFee = amountIn * (1 - lpFee)
  if (zeroForOne) {
    const sNext = 1 / (1 / s + inAfterFee / L)
    return L * (s - sNext)
  }
  const sNext = s + inAfterFee / L
  return L * (1 / s - 1 / sNext)
}

// Splits one-sided holdings into the two amounts a centered range at price s needs, by bisection on the swap size.
function recenterAmounts(x0, x1, s, L, sa, sb, lpFee, amounts) {
  const [u0, u1] = amounts(1, s, sa, sb)
  const zeroForOne = x0 > 0
  const held = zeroForOne ? x0 : x1
  let lo = 0
  let hi = held
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    const out = swapOut(s, L, mid, zeroForOne, lpFee)
    const a0 = zeroForOne ? held - mid : out
    const a1 = zeroForOne ? out : held - mid
    // too little of the token we are buying: swap more
    if (zeroForOne ? a1 / u1 < a0 / u0 : a0 / u0 < a1 / u1) lo = mid
    else hi = mid
  }
  const out = swapOut(s, L, lo, zeroForOne, lpFee)
  const a0 = zeroForOne ? held - lo : out
  const a1 = zeroForOne ? out : held - lo
  return Math.min(a0 / u0, a1 / u1)
}

function load(window, pool) {
  const dir = `data/${window.id}/`
  const meta = JSON.parse(read(dir + 'meta.json'))
  const toTime = (block) => meta.fromTs + ((block - meta.from) * (meta.headTs - meta.fromTs)) / (meta.head - meta.from)
  const swaps = read(`${dir}swaps-${pool.poolId.slice(2, 10)}.csv`)
    .trim()
    .split('\n')
    .map((line) => line.split(','))
    .map((r) => ({ t: toTime(Number(r[0])), s: Number(BigInt(r[2])) / Q96, L: Number(BigInt(r[3])) }))
  return swaps
}

// Value in USD at the end of the window, fees included, minus the cost of each move.
// width: range width as a fraction of price; k: distance past the edge, in range widths, before a move;
// delaySeconds: how long the price stays out of range first. delay Infinity = the position never moves.
// recenter: each move swaps into a range centered on the price instead of staying one-sided.
function replay(pool, swaps, width, delaySeconds, k, recenter = false) {
  const lpFee = pool.fee / 1e6
  const stableIs1 = /USD/.test(pool.symbol1)
  const usd = (a0, a1, s) =>
    stableIs1 ? (a0 * s * s + a1) / 10 ** pool.decimals1 : (a0 + a1 / (s * s)) / 10 ** pool.decimals0
  const amounts = (l, s, sa, sb) => {
    const c = Math.min(Math.max(s, sa), sb)
    return [l * (1 / c - 1 / sb), l * (c - sa)]
  }
  const s0 = swaps[0].s
  const sa0 = s0 / Math.sqrt(1 + width)
  const sb0 = s0 * Math.sqrt(1 + width)
  const [u0, u1] = amounts(1, s0, sa0, sb0)
  let p = { l: CAPITAL_USD / usd(u0, u1, s0), sa: sa0, sb: sb0 }
  let f0 = 0
  let f1 = 0
  let moves = 0
  let swapCostUsd = 0
  let outSince = -1
  const far = Math.sqrt(1 + k * width)
  for (let i = 1; i < swaps.length; i++) {
    const a = swaps[i - 1].s
    const b = swaps[i].s
    const L = swaps[i].L
    // fees of the price path inside our range, shared with the pool's active liquidity
    const lo = Math.max(Math.min(a, b), p.sa)
    const hi = Math.min(Math.max(a, b), p.sb)
    if (hi > lo && L > 0) {
      const share = p.l / (L + p.l)
      if (b > a) f1 += lpFee * L * (hi - lo) * share
      else f0 += lpFee * L * (1 / lo - 1 / hi) * share
    }
    if (b >= p.sa && b <= p.sb) {
      outSince = -1
      continue
    }
    if (outSince < 0) outSince = swaps[i].t
    if (delaySeconds === Infinity || swaps[i].t - outSince < delaySeconds) continue
    if (!(b > p.sb * far || b < p.sa / far)) continue
    const [x0, x1] = amounts(p.l, b, p.sa, p.sb)
    const r = p.sb / p.sa
    // with no active liquidity there is nothing to swap against: the move stays one-sided
    if (recenter && L > 0) {
      const sa = b / Math.sqrt(r)
      const sb = b * Math.sqrt(r)
      const l = recenterAmounts(x0, x1, b, L, sa, sb, lpFee, amounts)
      const [c0, c1] = amounts(l, b, sa, sb)
      swapCostUsd += usd(x0, x1, b) - usd(c0, c1, b)
      p = { l, sa, sb }
    } else {
      // the tokens held become a one-sided range next to the price: no swap
      p = b > p.sb ? { l: x1 / (b - b / r), sa: b / r, sb: b } : { l: x0 / (1 / b - 1 / (b * r)), sa: b, sb: b * r }
    }
    moves++
    outSince = -1
  }
  const sEnd = swaps[swaps.length - 1].s
  const [e0, e1] = amounts(p.l, sEnd, p.sa, p.sb)
  return { value: usd(e0, e1, sEnd) + usd(f0, f1, sEnd) - moves * MOVE_COST_USD, moves, swapCostUsd }
}

const { windows } = JSON.parse(read('windows.json'))
const rows = []
for (const window of windows) {
  for (const pool of window.pools) {
    const swaps = load(window, pool)
    const row = {
      window: window.id,
      label: window.label,
      network: window.network,
      fromTime: window.fromTime,
      toTime: window.toTime,
      pair: `${pool.symbol0}/${pool.symbol1}`,
      feePercent: pool.fee / 1e4,
      nativeEth: pool.currency0 === NATIVE,
      swaps: swaps.length,
      watchCostUsd: swaps.length * WATCH.usdPerSwap,
    }
    for (const [name, rule] of Object.entries(RULES)) {
      const left = replay(pool, swaps, rule.width, Infinity, 0)
      const moved = replay(pool, swaps, rule.width, rule.delaySeconds, rule.k, rule.recenter === true)
      row[name] = { vsLeftAloneUsd: moved.value - left.value, moves: moved.moves }
      if (rule.recenter) row[name].swapCostUsd = moved.swapCostUsd
    }
    row.chaser.netUsd = row.chaser.vsLeftAloneUsd - row.watchCostUsd
    row.centered.netUsd = row.centered.vsLeftAloneUsd - row.watchCostUsd
    rows.push(row)
  }
}

const sum = (list, f) => list.reduce((a, r) => a + f(r), 0)
const unichain = rows.filter((r) => r.network === 'unichain')
const base = rows.filter((r) => r.network === 'base')
const summary = {
  unichain: {
    windows: unichain.length,
    swaps: sum(unichain, (r) => r.swaps),
    chaserVsLeftAloneUsd: sum(unichain, (r) => r.chaser.vsLeftAloneUsd),
    watchCostUsd: sum(unichain, (r) => r.watchCostUsd),
    chaserNetUsd: sum(unichain, (r) => r.chaser.netUsd),
    chaserWorstWindowUsd: Math.min(...unichain.map((r) => r.chaser.vsLeftAloneUsd)),
    erc20OnlyNetUsd: sum(unichain.filter((r) => !r.nativeEth), (r) => r.chaser.netUsd),
    closerVsLeftAloneUsd: sum(unichain, (r) => r.closer.vsLeftAloneUsd),
    chaseVsLeftAloneUsd: sum(unichain, (r) => r.chase.vsLeftAloneUsd),
    centeredVsLeftAloneUsd: sum(unichain, (r) => r.centered.vsLeftAloneUsd),
    centeredNetUsd: sum(unichain, (r) => r.centered.netUsd),
    centeredSwapCostUsd: sum(unichain, (r) => r.centered.swapCostUsd),
    centeredWorstWindowUsd: Math.min(...unichain.map((r) => r.centered.vsLeftAloneUsd)),
  },
  baseOutOfSample: {
    windows: base.length,
    swaps: sum(base, (r) => r.swaps),
    chaserVsLeftAloneUsd: sum(base, (r) => r.chaser.vsLeftAloneUsd),
    chaserNetUsd: sum(base, (r) => r.chaser.netUsd),
    chaseVsLeftAloneUsd: sum(base, (r) => r.chase.vsLeftAloneUsd),
    centeredVsLeftAloneUsd: sum(base, (r) => r.centered.vsLeftAloneUsd),
  },
}

const results = { capitalUsd: CAPITAL_USD, moveCostUsd: MOVE_COST_USD, watch: WATCH, rules: RULES, summary, rows }
writeFileSync(new URL('results.json', here), JSON.stringify(results, (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v), 2) + '\n')

const f = (n) => n.toFixed(0).padStart(6)
for (const r of rows) {
  console.log(
    `${r.window.padEnd(13)} ${r.pair.padEnd(11)} swaps ${String(r.swaps).padStart(7)} | chaser ${f(r.chaser.vsLeftAloneUsd)} (${r.chaser.moves} moves) net ${f(r.chaser.netUsd)} | closer ${f(r.closer.vsLeftAloneUsd)} | chase ${f(r.chase.vsLeftAloneUsd)} | centered ${f(r.centered.vsLeftAloneUsd)} (swaps -${f(r.centered.swapCostUsd)})`,
  )
}
console.log(JSON.stringify(summary, null, 2))
