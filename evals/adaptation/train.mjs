import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { readFileSync, writeFileSync } from 'node:fs'
import { fresh, successor, evaluateRank, ndcg, initial } from '../../engine/ranking.mjs'
import { digest } from '../../engine/cartridge.mjs'
import assert from 'node:assert/strict'
const dir = process.argv[2]
const methods = ['supervised', 'fixed', 'recursive']
const sets = ['scifact', 'nfcorpus'].map((n) =>
  JSON.parse(gunzipSync(readFileSync(join(dir, n + '-train.gz')))).sort((a, b) =>
    a.key.localeCompare(b.key),
  ),
)
const streams = []
for (const seed of [0, 1]) {
  const state = Object.fromEntries(methods.map((k) => [k, fresh()]))
  const windows = [],
    retention = [],
    seen = new Set()
  for (let j = 0; j < 3; j++) {
    const train = [],
      probe = []
    for (const data of sets) {
      const group = data.filter((_, i) => i % 6 === 2 * j + seed)
      for (const [i, row] of group.entries()) {
        assert.ok(!seen.has(row.key))
        seen.add(row.key)
        if (i % 4 === 0) probe.push(row)
        else train.push({ ...row, weight: 1 / group.length })
      }
    }
    const report = {}
    for (const k of methods) {
      const result = successor(state[k], train, probe, retention, k)
      report[k] = { parent: digest(state[k]), ...result }
      state[k] = result.state
      console.log(seed, j, k, result.prior.toFixed(4), result.next.toFixed(4), result.accepted)
    }
    windows.push({
      training: train.length,
      qualified: probe.length,
      retained: retention.length,
      partition: digest([[...train].map((r) => r.key), probe.map((r) => r.key)]),
      report,
    })
    retention.push(...probe)
  }
  const reference = Object.fromEntries(
    Object.entries({
      fusion: initial(),
      lexical: null,
      ...Object.fromEntries(methods.map((k) => [k, state[k].w])),
    }).map(([k, w]) => [
      k,
      retention.reduce((a, r) => a + (w ? evaluateRank(w, r) : ndcg(r.lex, r.ideal)), 0) /
        retention.length,
    ]),
  )
  console.log(reference)
  streams.push({ seed, windows, reference, checkpoint: digest(state), state })
}
writeFileSync(join(dir, 'controllers.json'), JSON.stringify(streams, null, 2) + '\n')
