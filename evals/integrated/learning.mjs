import { register } from './flow.mjs'
import { discover, calculate } from '../../engine/research.mjs'
import {
  blank,
  train,
  replay,
  qualify,
  evaluate,
  suggest,
  menu,
} from '../../engine/research-policy.mjs'
import { seal } from '../../engine/governor.mjs'
import assert from 'node:assert/strict'

// Perturb one join, observation or unrelated report at a time. Each identifier
// namespace is confined to one split. No example enters a user archive.
export function caseOf(i, family) {
  const d = register(i % 3 === 0 ? 90 : 5 + (i % 7), i % 5 === 0 ? 385 : 0)
  const n = family * 1000 + i
  for (const s of d.sources) {
    s.text = s.text
      .replaceAll('G83', 'B' + n)
      .replaceAll('T43', 'P' + n)
      .replaceAll('C44', 'V' + n)
    s.locator = 'Simulation ' + n
    s.kind = 'Synthetic'
  }
  if (i % 4 === 1) {
    d.sources.splice(3, 1)
    for (const s of d.sources) s.text = s.text.replaceAll('V' + n, 'B' + n)
  }
  if (i % 4 === 2) d.sources.splice(1, 1)
  if (i % 4 === 3) d.sources.splice(3)
  return d
}
function set(family) {
  return Array.from({ length: 12 }, (_, i) => {
    const d = caseOf(i, family)
    const t = discover(d.question, d.sources, { learn: true, integrated: true })
    const truth = calculate(d.sources, t)
    const row = replay(d, truth)
    return { ...row, source: seal(d), family }
  })
}
export function streams() {
  const reports = []
  for (const stream of [10, 30]) {
    const data = Array.from({ length: 7 }, (_, k) => set(stream + k))
    const hold = data[6],
      windows = []
    let original = blank(),
      adaptive = blank(),
      supervised = blank(),
      history = [],
      rate = 0.18
    for (let i = 0; i < 3; i++) {
      const rows = data[2 * i],
        probe = data[2 * i + 1]
      history.push(...rows)
      const update = (w, rate, mode) => {
        const { w: next, ...metrics } = train(w, history, { rate, seed: stream + 17 + i, mode })
        const check = qualify(w, next, probe, history)
        const retained = check.accepted ? next : w
        return {
          retained,
          entry: {
            rate,
            mode,
            ...metrics,
            check,
            parent: seal(w),
            candidate: seal(next),
            after: seal(retained),
            weights: next,
          },
        }
      }
      const a = update(original, 0.18, 'policy'),
        b = update(adaptive, rate, 'policy'),
        c = update(supervised, 0.18, 'supervised')
      windows.push({
        index: i,
        from: rows[0].family,
        qualification: probe[0].family,
        original: a.entry,
        evolved: b.entry,
        supervised: c.entry,
      })
      original = a.retained
      adaptive = b.retained
      supervised = c.retained
      rate = b.entry.check.accepted ? Math.min(0.36, rate * 1.4) : Math.max(0.04, rate * 0.5)
    }
    const degraded = blank()
    degraded[menu.findIndex((a) => a.kind === 'stop')][0] = 5
    const rejection = qualify(adaptive, degraded, data[5], history)
    assert.ok(!rejection.accepted)
    const restored = JSON.parse(JSON.stringify(adaptive))
    assert.equal(seal(restored), seal(adaptive))
    const final = Object.fromEntries(
      Object.entries({
        fixed: 'query',
        reader: 'backtrack',
        supervised,
        original,
        adaptive: restored,
      }).map(([k, w]) => [k, evaluate(w, hold)]),
    )
    reports.push({
      stream,
      windows,
      rejection,
      final,
      unseen: hold.map((r) => ({ source: r.source, action: suggest(restored, r.x) })),
      transfer: hold[0].family,
    })
  }
  return reports
}
