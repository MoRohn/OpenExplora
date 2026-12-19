import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import protocol from './protocol.json' with { type: 'json' }
import spec from './continue.json' with { type: 'json' }
import { defaultRule, recommendation } from '../../engine/inquiry-policy.mjs'
import { problem, start, iterate, walk, mean } from '../../engine/inquiry-switch.mjs'
import { paired, summarize } from '../adaptation/report.mjs'
const dir = resolve(process.argv[2])
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const read = (k) => JSON.parse(readFileSync(join(dir, k + '.json')))
const load = (k) =>
  read(k)
    .map((d) => problem(d, k))
    .sort((a, b) => (a.block < b.block ? -1 : 1))
const book = read('book')
assert.equal(hash(book), '3c021955ba2e1a25b8a14dc7e77cb96e6199923ec92f0d6be4cd7e59a409de1d')
const modes = ['fixed', 'recursive']
if (process.argv[3] === '--train') {
  const run = {}
  for (const [kind, { train }] of Object.entries(protocol.domains)) {
    const sets = train.map(load)
    run[kind] = [0, 1].map((stream) => {
      const states = Object.fromEntries(modes.map((m) => [m, start(kind)]))
      const windows = [],
        old = []
      for (let k = 0; k < 3; k++) {
        const fit = [],
          gate = []
        for (const set of sets)
          set
            .filter((_, i) => i % 6 === 2 * k + stream)
            .forEach((row, i) => (i % 4 ? fit : gate).push(row))
        const summary = {}
        for (const mode of modes) {
          const { state, ...report } = iterate(states[mode], fit, gate, old, mode)
          summary[mode] = { ...report, previous: hash(states[mode]), next: hash(state) }
          states[mode] = state
        }
        windows.push(summary)
        old.push(...gate)
      }
      console.log(
        kind,
        stream,
        windows.map((v) => v.recursive.accepted),
      )
      return { stream, windows, states, sha: hash(states) }
    })
  }
  writeFileSync(join(dir, 'switch.json'), JSON.stringify(run) + '\n')
  console.log(hash(run))
} else {
  const run = read('switch')
  assert.equal(hash(run), 'edc6d5044431819927443889e732d080a6f805350c94b64971e97230e2376d38')
  const results = {}
  for (const [kind, groups] of Object.entries(spec.newSets)) {
    const seen = new Set(
      [...protocol.domains[kind].train, ...protocol.domains[kind].transfer].flatMap((s) =>
        read(s).map((r) => r.group),
      ),
    )
    for (const group of groups) {
      const rows = load(group)
      for (const r of rows) {
        assert.ok(!seen.has(r.block))
        seen.add(r.block)
      }
      results[group] = run[kind].map(({ stream, states, sha }) => {
        assert.equal(hash(states), sha)
        const base = book[kind][stream]
        const cases = rows.map((r) => {
          const choices = {
            default: defaultRule[kind],
            single: base.single,
            frozen: recommendation(base.states.recursive.w, r.p.features),
            ...states,
          }
          return {
            block: r.block,
            ...Object.fromEntries(Object.entries(choices).map(([k, w]) => [k, walk(w, r)])),
          }
        })
        const scores = Object.fromEntries(
          ['default', 'single', 'frozen', ...modes].map((k) => [k, mean(cases.map((c) => c[k]))]),
        )
        const contrasts = Object.fromEntries(
          ['default', 'single', 'frozen', 'fixed'].map((k) => [
            k,
            paired(cases, (c) => c.recursive.reward - c[k].reward),
          ]),
        )
        const pass = Object.entries(contrasts).every(
          ([k, v]) => v.interval[0] > 0 && scores.recursive.yield >= scores[k].yield,
        )
        const switched = cases.filter((c) => new Set(c.recursive.rules).size > 1).length
        writeFileSync(join(dir, group + '-' + stream + '.gz'), gzipSync(JSON.stringify(cases)))
        console.log(
          group,
          stream,
          switched,
          Object.values(scores).map((s) => s.reward.toFixed(4)),
        )
        return { stream, switched, scores, contrasts, pass }
      })
    }
  }
  writeFileSync(join(dir, 'followup.json'), summarize({ hash: hash(run), results }))
}
