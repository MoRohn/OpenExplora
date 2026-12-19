import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import protocol from './protocol.json' with { type: 'json' }
import { lesson, menus } from '../../engine/inquiry.mjs'
import {
  defaultRule,
  initial,
  improve,
  recommendation,
  bestFixed,
} from '../../engine/inquiry-policy.mjs'
import { paired, summarize } from '../adaptation/report.mjs'
const dir = resolve(process.argv[2])
const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const save = (name, r) => writeFileSync(join(dir, name + '.json'), summarize(r))
const read = (k) => JSON.parse(readFileSync(join(dir, k + '.json')))
const load = (group, kind) => {
  const rows = read(group)
    .map((d) => {
      const l = lesson(d.question, [d])
      assert.equal(l.kind, kind)
      return { ...l, group, block: d.group }
    })
    .sort((a, b) => (a.block < b.block ? -1 : 1))
  assert.equal(new Set(rows.map((r) => r.block)).size, rows.length)
  return rows
}
import candidate from '../../engine/inquiry-v1.json' with { type: 'json' }
function check(book) {
  assert.equal(digest(book), '3c021955ba2e1a25b8a14dc7e77cb96e6199923ec92f0d6be4cd7e59a409de1d')
  for (const [kind, rows] of Object.entries(book))
    assert.deepEqual(rows[0].states.recursive.w, candidate[kind])
}
const methods = ['fixed', 'supervised', 'recursive']
if (process.argv[3] === '--train') {
  const book = {}
  for (const [kind, spec] of Object.entries(protocol.domains)) {
    const sets = spec.train.map((k) => load(k, kind))
    const seen = new Set()
    book[kind] = [0, 1].map((stream) => {
      const states = Object.fromEntries(methods.map((k) => [k, initial(kind)]))
      const windows = [],
        old = [],
        history = []
      for (let k = 0; k < 3; k++) {
        const examples = [],
          probe = []
        for (const set of sets)
          set
            .filter((_, i) => i % 6 === 2 * k + stream)
            .forEach((r, i) => {
              assert.ok(!seen.has(r.block))
              seen.add(r.block)
              if (i % 4 === 0) probe.push(r)
              else examples.push(r)
            })
        history.push(...examples)
        const report = {
          train: examples.length,
          probe: probe.length,
          retention: old.length,
          partition: digest([examples, probe]),
        }
        for (const key of methods) {
          const update = improve(states[key], examples, probe, old, key)
          report[key] = { parent: digest(states[key]), ...update }
          states[key] = update.state
        }
        windows.push(report)
        old.push(...probe)
      }
      const single = bestFixed(history)
      console.log(
        kind,
        stream,
        menus[kind][single],
        windows.map((w) => [
          w.recursive.accepted,
          w.recursive.prior.reward,
          w.recursive.candidate.reward,
        ]),
      )
      return { stream, single, windows, states, sha: digest(states) }
    })
  }
  writeFileSync(join(dir, 'book.json'), JSON.stringify(book) + '\n')
  check(book)
  console.log(digest(book))
} else {
  const book = read('book')
  check(book)
  const result = {}
  for (const [kind, spec] of Object.entries(protocol.domains)) {
    for (const source of spec.transfer) {
      const rows = load(source, kind)
      result[source] = book[kind].map(({ states, stream, sha, single }) => {
        assert.equal(digest(states), sha)
        const choices = {
          order: 0,
          default: defaultRule[kind],
          single,
          ...Object.fromEntries(methods.map((k) => [k, states[k].w])),
        }
        const cases = rows.map((r) => {
          const ids = Object.fromEntries(
            Object.entries(choices).map(([k, w]) => [
              k,
              typeof w === 'number' ? w : recommendation(w, r.x),
            ]),
          )
          return {
            block: r.block,
            ids,
            ...Object.fromEntries(
              Object.entries(ids).map(([k, i]) => [k, [r.rewards[i], r.final[i]]]),
            ),
          }
        })
        const means = Object.fromEntries(
          Object.keys(choices).map((k) => [
            k,
            [0, 1].map((j) => cases.reduce((s, r) => s + r[k][j], 0) / cases.length),
          ]),
        )
        const contrasts = Object.fromEntries(
          Object.keys(choices)
            .filter((k) => k !== 'recursive')
            .map((k) => [k, paired(cases, (r) => r.recursive[0] - r[k][0])]),
        )
        const pass = Object.entries(contrasts).every(
          ([k, v]) => v.interval[0] > 0 && means.recursive[1] >= means[k][1],
        )
        const actions = Object.fromEntries(
          Object.entries(Object.groupBy(cases, (r) => menus[kind][r.ids.recursive])).map(
            ([k, v]) => [k, v.length],
          ),
        )
        writeFileSync(join(dir, source + '-' + stream + '.gz'), gzipSync(JSON.stringify(cases)))
        console.log(
          source,
          stream,
          cases.length,
          Object.values(means)
            .map((m) => m[0].toFixed(4))
            .join(' '),
          actions,
        )
        return { stream, sha, kind, n: cases.length, actions, means, contrasts, pass }
      })
    }
  }
  save('audit', { book: digest(book), result })
}
