import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { episode, controls } from '../../engine/adaptation.mjs'
import { publicPolicy } from '../../engine/outlook.mjs'
import { external, bucket } from '../annual/data.mjs'
import { stations } from '../annual/sensors.mjs'
import { paired, summarize } from './report.mjs'
import protocol from './protocol.json' with { type: 'json' }
const dir = process.argv[2],
  policy = publicPolicy()
const fresh = JSON.parse(readFileSync(join(dir, 'series.json')))
const reports = {}
for (const name of ['annual', 'beijing', ...protocol.forecast.new]) {
  const rows = [],
    channels = {}
  const annual = name === 'annual'
  function run(data, key, channel) {
    let start = 0
    while (start < data.length) {
      if (data[start] === null) {
        start++
        continue
      }
      let end = start + 1
      while (end < data.length && data[end] !== null && end - start < 112) end++
      if (end - start >= 11) {
        const seq = episode(data.slice(start, end), annual ? 2 : 3, policy)
        for (const [j, row] of seq.rows.entries()) {
          const t = start + j + 10
          rows.push({
            block: annual
              ? key
              : name === 'beijing'
                ? key + ':' + Math.floor(t / 112)
                : Math.floor(t / 112),
            channel,
            t,
            third: Math.min(2, Math.floor(((t - 10) * 3) / (data.length - 10))),
            ...row.errors,
          })
        }
      }
      start = end
    }
  }
  if (annual) {
    for (const [k, v] of Object.entries(external().values))
      for (const [iso, x] of Object.entries(v)) if (bucket(iso) >= 7) run(x.slice(16, 33), iso, k)
  } else if (name === 'beijing') {
    for (const [site, v] of Object.entries(stations).slice(8, 12))
      for (const [k, x] of Object.entries(v)) run(x.slice(4384, 5844), site, k)
  } else for (const [k, x] of Object.entries(fresh[name])) run(x, k, k)
  const compare = (rs) =>
    Object.fromEntries(
      controls.map((k) => [k, [0, 1].map((j) => rs.reduce((s, r) => s + r[k][j], 0) / rs.length)]),
    )
  const groups = (field) =>
    Object.fromEntries(
      Object.entries(Object.groupBy(rows, (x) => x[field])).map(([k, rs]) => [
        k,
        { n: rs.length, means: compare(rs) },
      ]),
    )
  const contrasts = Object.fromEntries(
    controls
      .slice(0, -1)
      .map((k) => [k, [0, 1].map((j) => paired(rows, (r) => r.recursive[j] - r[k][j]))]),
  )
  const means = compare(rows)
  reports[name] = {
    n: rows.length,
    blocks: new Set(rows.map((r) => r.block)).size,
    means,
    contrasts,
    thirds: groups('third'),
    channels: groups('channel'),
    pass: Object.values(contrasts)
      .flat()
      .every((c) => c.interval[1] < 0),
  }
  console.log(
    name,
    rows.length,
    controls.map((k) => means[k].map((x) => x.toFixed(4)).join('/')).join(' '),
  )
  writeFileSync(join(dir, name + '-forecast.gz'), gzipSync(JSON.stringify(rows)))
}
writeFileSync(join(dir, 'forecast.json'), summarize(reports))
