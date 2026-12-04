// Packs the swaps of each window and pool as 7 bytes each (4 bytes timestamp, 3 bytes signed tick) in hex,
// the form the Foundry replay reads. Timestamps use the same block-to-time mapping as simulate.mjs.
// Usage: node backtest/replay/prepare.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const out = new URL('data/', import.meta.url)
mkdirSync(out, { recursive: true })
const { windows } = JSON.parse(readFileSync(new URL('windows.json', root), 'utf8'))
const manifest = []
for (const w of windows) {
  const meta = JSON.parse(readFileSync(new URL(`data/${w.id}/meta.json`, root), 'utf8'))
  const toTime = (b) => Math.round(meta.fromTs + ((b - meta.from) * (meta.headTs - meta.fromTs)) / (meta.head - meta.from))
  for (const pool of w.pools) {
    const key = pool.poolId.slice(2, 10)
    const rows = readFileSync(new URL(`data/${w.id}/swaps-${key}.csv`, root), 'utf8').trim().split('\n').map((l) => l.split(','))
    let hex = ''
    for (const r of rows) {
      const ts = toTime(Number(r[0]))
      const tick = Number(r[4])
      hex += ts.toString(16).padStart(8, '0') + (tick < 0 ? tick + 2 ** 24 : tick).toString(16).padStart(6, '0')
    }
    const name = `${w.id}-${key}`
    writeFileSync(new URL(`${name}.hex`, out), hex)
    manifest.push({ name, window: w.id, pool: `${pool.symbol0}/${pool.symbol1}`, tickSpacing: pool.tickSpacing, swaps: rows.length })
  }
}
writeFileSync(new URL('manifest.json', out), JSON.stringify(manifest, null, 1))
console.log(manifest.map((m) => `${m.name} ${m.pool} spacing ${m.tickSpacing} swaps ${m.swaps}`).join('\n'))
