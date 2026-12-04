// Values the moves the real Reactive contract asked for (moves/<name>-c<confirm>.csv) with the pool model of
// simulate.mjs: fees from each swap's price path and active liquidity, position amounts from the ranges in ticks.
// Compares each vault with the same first range left alone. Usage: node backtest/replay/value.mjs
import { readFileSync, existsSync, writeFileSync } from 'node:fs'

const here = new URL('.', import.meta.url)
const root = new URL('../', import.meta.url)
const CAPITAL_USD = 10_000
const MOVE_COST_USD = 0.05
const Q96 = 2 ** 96
// range width in ticks; files of other widths carry a -w<width> suffix
const WIDTH = Number(process.env.WIDTH || 960)
const SUFFIX = WIDTH === 960 ? '' : `-w${WIDTH}`
const SPACING = 10
const WATCH_USD_PER_SWAP = 0.0117685 * 0.00181637
const NATIVE = '0x0000000000000000000000000000000000000000'
const sq = (tick) => Math.pow(1.0001, tick / 2)
const floorTo = (t, s) => Math.floor(t / s) * s

const { windows } = JSON.parse(readFileSync(new URL('windows.json', root), 'utf8'))
const rows = []
for (const w of windows) {
  const meta = JSON.parse(readFileSync(new URL(`data/${w.id}/meta.json`, root), 'utf8'))
  for (const pool of w.pools) {
    const key = pool.poolId.slice(2, 10)
    const swaps = readFileSync(new URL(`data/${w.id}/swaps-${key}.csv`, root), 'utf8').trim().split('\n')
      .map((l) => l.split(',')).map((r) => ({ s: Number(BigInt(r[2])) / Q96, L: Number(BigInt(r[3])), tick: Number(r[4]) }))
    const stableIs1 = /USD/.test(pool.symbol1)
    const usd = (a0, a1, s) => stableIs1 ? (a0 * s * s + a1) / 10 ** pool.decimals1 : (a0 + a1 / (s * s)) / 10 ** pool.decimals0
    const amounts = (l, s, sa, sb) => { const c = Math.min(Math.max(s, sa), sb); return [l * (1 / c - 1 / sb), l * (c - sa)] }
    const lpFee = pool.fee / 1e6
    const lower0 = floorTo(swaps[0].tick - WIDTH / 2, SPACING)
    const run = (moveList) => {
      let sa = sq(lower0), sb = sq(lower0 + WIDTH)
      const [u0, u1] = amounts(1, swaps[0].s, sa, sb)
      let l = CAPITAL_USD / usd(u0, u1, swaps[0].s)
      let f0 = 0, f1 = 0, m = 0
      const at = new Map(moveList.map((x) => [x.idx, x]))
      for (let i = 1; i < swaps.length; i++) {
        const a = swaps[i - 1].s, b = swaps[i].s, L = swaps[i].L
        const lo = Math.max(Math.min(a, b), sa), hi = Math.min(Math.max(a, b), sb)
        if (hi > lo && L > 0) {
          const share = l / (L + l)
          if (b > a) f1 += lpFee * L * (hi - lo) * share
          else f0 += lpFee * L * (1 / lo - 1 / hi) * share
        }
        const mv = at.get(i)
        if (!mv) continue
        // the tokens the position holds go into the new one-sided range: no swap
        const [x0, x1] = amounts(l, b, sa, sb)
        const na = sq(mv.lower), nb = sq(mv.upper)
        l = mv.up ? x1 / (nb - na) : x0 / (1 / na - 1 / nb)
        sa = na; sb = nb; m++
      }
      const sEnd = swaps[swaps.length - 1].s
      const [e0, e1] = amounts(l, sEnd, sa, sb)
      return { value: usd(e0, e1, sEnd) + usd(f0, f1, sEnd) - m * MOVE_COST_USD, moves: m }
    }
    const left = run([])
    for (const confirm of [30, 60, 900]) {
      const file = new URL(`moves/${w.id}-${key}-c${confirm}${SUFFIX}.csv`, here)
      if (!existsSync(file)) continue
      const list = readFileSync(file, 'utf8').trim().split('\n').slice(1).filter(Boolean).map((l) => l.split(','))
        .map((r) => ({ idx: Number(r[0]), up: r[3] === 'up', lower: Number(r[4]), upper: Number(r[5]) }))
      const moved = run(list)
      const watch = swaps.length * WATCH_USD_PER_SWAP
      rows.push({ window: w.id, pair: `${pool.symbol0}/${pool.symbol1}`, erc20: pool.currency0 !== NATIVE, confirm, swaps: swaps.length,
        moves: moved.moves, vsLeftAloneUsd: moved.value - left.value, watchUsd: watch, netUsd: moved.value - left.value - watch })
    }
  }
}
writeFileSync(new URL(`moves/value${SUFFIX}.json`, here), JSON.stringify(rows, null, 1))
for (const c of [30, 60, 900]) {
  console.log(`--- confirm ${c} s`)
  for (const r of rows.filter((x) => x.confirm === c)) console.log(`${r.window.padEnd(13)} ${r.pair.padEnd(11)} ${r.erc20 ? 'erc20 ' : 'native'} moves ${r.moves} vsLeft ${r.vsLeftAloneUsd.toFixed(0).padStart(6)} net ${r.netUsd.toFixed(0).padStart(6)}`)
  const sum = (f) => rows.filter((x) => x.confirm === c && f(x)).reduce((a, x) => a + x.netUsd, 0)
  console.log(`total net unichain ${sum((x) => x.window !== 'base-holdout').toFixed(0)} | erc20 only ${sum((x) => x.erc20 && x.window !== 'base-holdout').toFixed(0)} | base ${sum((x) => x.window === 'base-holdout').toFixed(0)}`)
}
