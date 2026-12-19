import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { start, examples, evolve, forecastLoss } from '../../learning/feedback.mjs'
import { publicPolicy } from '../../engine/outlook.mjs'
import { digest } from '../../engine/cartridge.mjs'
import { paired, summarize } from './report.mjs'
import design from './transfer.json' with { type: 'json' }
import assert from 'node:assert/strict'
const dir = process.argv[2]
import replication from './replication.json' with { type: 'json' }
import { createHash } from 'node:crypto'
import refinement from './refinement.json' with { type: 'json' }
const refined = process.argv.includes('--refined')
const extra = process.argv[3] === '--replicate'
const data = JSON.parse(readFileSync(join(dir, extra ? 'replication.json' : 'power.json')))
const methods = ['fixed', 'supervised', 'recursive', ...(refined ? ['original'] : [])]
const policy = publicPolicy()
function episodes(code, from, to, limit = Infinity) {
  const groups = []
  for (const [key, values] of Object.entries(data).filter(([k]) => k.startsWith(code + '_'))) {
    let n = 0
    for (let i = from; i + 112 <= Math.min(to, values.length) && n < limit; i += 112) {
      const xs = values.slice(i, i + 112)
      if (!xs.every(Number.isFinite) || (refined && !key.endsWith('_load'))) continue
      n++
      groups.push({ key, block: i, rows: examples(xs, policy) })
    }
  }
  return groups
}
const file = join(dir, refined ? 'refined.json' : 'successors.json')
if (process.argv[3] === '--train') {
  const streams = design.development.map((codes) => {
    const states = Object.fromEntries(methods.map((k) => [k, start(refined ? 7 : 4)]))
    const old = [],
      windows = []
    for (const code of codes) {
      const train = episodes(code, 0, 1680, 10).flatMap((g) => g.rows)
      const probe = episodes(code, 1680, 2240).flatMap((g) => g.rows)
      const report = { code, train: train.length, probe: probe.length, retain: old.length }
      for (const k of methods) {
        const next = evolve(states[k], train, probe, old, k)
        report[k] = { parent: digest(states[k]), ...next }
        states[k] = next.state
        console.log(code, k, next.accepted, next.candidate)
      }
      old.push(...probe)
      windows.push(report)
    }
    return { windows, states, checkpoint: digest(states) }
  })
  writeFileSync(file, JSON.stringify(streams, null, 2) + '\n')
} else {
  if (extra)
    assert.equal(
      createHash('sha256').update(readFileSync(file)).digest('hex'),
      refined ? refinement.successors : replication.successors,
    )
  const streams = JSON.parse(readFileSync(file))
  const reports = streams.map(({ states, checkpoint }, seed) => {
    assert.equal(digest(states), checkpoint)
    const groups = {}
    for (const code of extra ? replication.countries : design.transfer) {
      const morocco = code.startsWith('MA')
      for (const { key, block, rows } of episodes(
        code,
        refined ? 2352 : morocco ? 0 : 5856,
        refined ? 5712 : Infinity,
      )) {
        const family = morocco ? 'Tetouan' : key.split('_')[1]
        const target = (groups[family] ??= [])
        const models = { untrained: start(refined ? 7 : 4), ...states }
        for (const row of rows)
          target.push({
            key,
            block,
            ...Object.fromEntries(
              Object.entries(models).map(([k, w]) => [k, forecastLoss(w, row)]),
            ),
            shipped: row.costs[1],
          })
      }
    }
    return Object.fromEntries(
      Object.entries(groups).map(([k, rows]) => {
        const names = refined
          ? refinement.controls
          : ['shipped', 'untrained', 'fixed', 'supervised', 'recursive']
        const avg = (rs) =>
          Object.fromEntries(
            names.map((n) => [
              n,
              [0, 1].map((j) => rs.reduce((s, r) => s + r[n][j], 0) / rs.length),
            ]),
          )
        const means = avg(rows)
        const contrasts = Object.fromEntries(
          names
            .slice(0, -1)
            .map((n) => [n, [0, 1].map((j) => paired(rows, (r) => r.recursive[j] - r[n][j]))]),
        )
        console.log(
          seed,
          k,
          rows.length,
          names.map((n) => means[n].map((v) => v.toFixed(5)).join('/')).join(' '),
        )
        writeFileSync(
          join(
            dir,
            (refined ? 'refined-' : extra ? 'replication-' : '') + k + seed + '-transfer.gz',
          ),
          gzipSync(JSON.stringify(rows)),
        )
        const locations = Object.fromEntries(
          Object.entries(Object.groupBy(rows, (r) => r.key)).map(([n, rs]) => [
            n,
            { n: rs.length, means: avg(rs) },
          ]),
        )
        const wins = (groups) =>
          Object.values(groups).filter((s) =>
            s.means.recursive.every((v, j) => v < s.means.fixed[j]),
          ).length
        const periods = Object.values(Object.groupBy(rows, (r) => r.block)).map((rs) => ({
          means: avg(rs),
        }))
        const missing = extra ? replication.countries.filter((c) => !locations[c + '_load']) : []
        return [
          k,
          {
            missing,
            countryWins: wins(locations),
            periodWins: wins(periods),
            checkpoint,
            n: rows.length,
            blocks: new Set(rows.map((r) => r.block)).size,
            means,
            contrasts,
            locations,
            pass:
              (!extra || wins(locations) > Object.keys(locations).length / 2) &&
              Object.values(contrasts)
                .flat()
                .every((c) => c.interval[1] < 0),
          },
        ]
      }),
    )
  })
  writeFileSync(
    join(
      dir,
      refined ? 'refined-results.json' : extra ? 'replication-results.json' : 'power-results.json',
    ),
    summarize(reports),
  )
}
