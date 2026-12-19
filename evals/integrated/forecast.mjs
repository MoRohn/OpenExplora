// Known development results. Use the historical trial weights, not the
// current sensor specialist, for the annual claim.
import { cases, external } from '../annual/data.mjs'
import { readings, stations, sensor } from '../annual/sensors.mjs'
import { readFileSync } from 'node:fs'
import { probabilities, blank } from '../../engine/annual-policy.mjs'
import { route } from '../../engine/outlook.mjs'
import { discriminate } from '../../engine/procedure.mjs'
import { seal } from '../../engine/governor.mjs'
import assert from 'node:assert/strict'
const read = (f) => JSON.parse(readFileSync(new URL('../../' + f, import.meta.url)))
const mean = (xs, k) => xs.reduce((s, r) => s + r[k], 0) / xs.length
const summarize = (xs) =>
  Object.fromEntries([
    ['n', xs.length],
    ...['last', 'specialist', 'routed', 'frequency', 'direction', 'routedDirection'].map((k) => [
      k,
      mean(xs, k),
    ]),
  ])
export function forecast(annual = true) {
  const archive = annual ? external().values : stations
  const ref = read('docs/learning/' + (annual ? 'annual' : 'sensors') + '.json')
  const w = read('engine/outlook-v1.json'),
    p = blank(),
    model = annual
      ? {
          level: w.level.slice(0, p.level.length).map((v) => v.slice(0, p.direction.length)),
          direction: w.direction.slice(0, p.direction.length),
        }
      : w
  assert.equal(seal(model), ref.weights)
  const trials = annual ? cases('audit', 'external') : readings('audit')
  const rows = trials.map((c) => {
    const at = annual ? c.year - 1990 : c.slot
    const h = (annual ? archive[c.code][c.iso] : archive[c.site][c.code]).slice(at - 10, at)
    const selected = discriminate(h)
    assert.equal(route(h), selected)
    const { action, p } = probabilities(model, c)
    const last = c.loss[0],
      specialist = c.loss[action],
      frequency = (c.frequency - c.rise) ** 2,
      direction = (p - c.rise) ** 2
    return {
      group: c.code,
      block: annual ? c.iso : c.site,
      at,
      selected,
      last,
      specialist,
      routed: selected ? specialist : last,
      frequency,
      direction,
      routedDirection: selected ? direction : frequency,
    }
  })
  const result = summarize(rows)
  for (const [a, b] of [
    ['last', 'ref'],
    ['specialist', 'current'],
  ])
    assert.ok(Math.abs(result[a] - ref.transfer.summary[b].level) < 1e-7)
  const groups = Object.entries(Object.groupBy(rows, (x) => x.group)).map(([group, xs]) => ({
    group,
    ...summarize(xs),
  }))
  const blocks = Object.values(Object.groupBy(rows, (x) => x.block))
  const delta = groups.map((x) => x.routed - x.last)
  let seed = 17
  const resamples = Array.from({ length: 500 }, () => {
    let total = 0,
      n = 0
    for (let i = 0; i < blocks.length; i++) {
      const block =
        blocks[
          Math.floor(
            ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * blocks.length,
          )
        ]
      for (const r of block) {
        total += r.routed - r.last
        n++
      }
    }
    return total / n
  }).sort((a, b) => a - b)
  const both = groups.filter((x) => x.specialist < x.last && x.direction < x.frequency).length
  return {
    dataset: annual ? ref.external : sensor.sha256,
    protocol: ref.protocol,
    weights: ref.weights,
    metric:
      'e / (mean absolute prior change + e), zero for exact predictions. Direction uses Brier loss.',
    result,
    both,
    groups,
    routedWins: groups.filter((x) => x.routed < x.last && x.routedDirection < x.frequency).length,
    equalGroupDelta: delta.reduce((a, b) => a + b) / delta.length,
    worst: groups[delta.indexOf(Math.max(...delta))],
    selected: rows.filter((x) => x.selected).length,
    clusters: blocks.length,
    clusterInterval: [resamples[12], resamples[487]],
    eligibleForPromotion: false,
  }
}
