import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { execFileSync } from 'node:child_process'
import { episode, comparison } from '../engine/adaptation.mjs'
import { publicPolicy } from '../engine/outlook.mjs'
import { examples, evolve, start } from '../learning/feedback.mjs'
import { gradient, fresh, successor, slate, order } from '../engine/ranking.mjs'
import { blank, policyLedger } from '../engine/research-policy.mjs'
import { fieldStudies } from '../web/field-studies.js'
const policy = publicPolicy()
const series = fieldStudies[0].sources[0].text
  .split('\n')
  .slice(1)
  .map((v) => Number(v.split(',')[1]))
test('each six-hour action is identical after truncating every future observation', () => {
  const all = episode(series, 3, policy)
  for (const [i, row] of all.rows.entries()) {
    const { errors, actual, ...before } = row
    assert.deepEqual(before, episode(series.slice(0, i + 10), 3, policy).next)
    assert.ok(
      Object.values(errors)
        .flat()
        .every((x) => x >= 0 && x <= 1),
    )
  }
  assert.notDeepEqual(all.next.level, all.rows[0].level)
  assert.throws(() => episode([...series, null], 3, policy))
  assert.throws(() => episode([...series, Infinity], 3, policy))
  assert.equal(comparison(Array(120).fill(7), 3, policy).scores.recursive[0], 0)
})
test('recursive learner updates only after revealing a reward, preserves a tied parent and forgets on reset', () => {
  const data = examples(series, policy)
  const future = examples([...series.slice(0, -1), -777], policy)
  for (const k of ['base', 'x', 'context']) assert.deepEqual(data.at(-1)[k], future.at(-1)[k])
  const w = start()
  const flat = examples(Array(55).fill(1), policy)
  const x = evolve(w, data, flat)
  assert.ok(x.signal.every((v) => v > 0))
  assert.equal(x.accepted[0], false)
  assert.deepEqual(x.state[0], w[0])
  assert.deepEqual(w, start())
  assert.deepEqual(x, evolve(w, data, flat))
  assert.throws(() => evolve(w, data, []))
  assert.ok(x.candidateWeights[0].some((a) => a.slice(1).some((v) => v !== 0)))
  const fixed = evolve(w, data, flat, [], 'fixed')
  assert.ok(fixed.candidateWeights.flat().every((a) => a.slice(1).every((v) => v === 0)))
})
test('exact ranking gradient matches a finite difference and non-informative examples skip', () => {
  const w = fresh()
  const { features } = slate(
    'Firth meter',
    [0, 1],
    [1, 0],
    (i) => ['Firth meter', 'other record'][i],
  )
  const r = { features, labels: [0, 1], ideal: [1] }
  const g = gradient(w.w, r)
  const objective = (weights) => {
    const logits = features.map((x) => Math.exp(x.reduce((s, a, i) => s + a * weights[i], 0)))
    return logits[1] / (logits[0] + logits[1])
  }
  for (const [i, v] of g.entries()) {
    const shift = (d) => w.w.map((x, j) => x + (i === j ? d : 0))
    assert.ok(Math.abs(v - (objective(shift(1e-5)) - objective(shift(-1e-5))) / 2e-5) < 1e-7)
  }
  assert.equal(gradient(w.w, { ...r, labels: [1, 1] }), null)
  const x = successor(w, [r], [r], [])
  assert.ok(x.accepted)
  assert.equal(order(x.state.w, features)[0], 1)
  const bad = successor(w, [r], [{ ...r, labels: [1, 0] }], [])
  assert.ok(!bad.accepted)
  assert.deepEqual(bad.state.w, w.w)
})
test('the unsafe first-generation checkpoint cannot survive migration or an all-gap window', () => {
  const db = new DatabaseSync(':memory:')
  try {
    policyLedger(db)
    db.exec(`INSERT INTO research_windows VALUES('old','old','{"version":1}','[]','{}',1,10)`)
    assert.deepEqual(policyLedger(db).checkpoint(), blank())
    const x = JSON.parse(execFileSync(process.execPath, ['evals/integrated/transfer.mjs']))
    assert.equal(x.window.accepted, false)
    assert.ok(x.guard.failures.includes('lost support'))
    assert.deepEqual(x.actions, ['backtrack', 'backtrack'])
  } finally {
    db.close()
  }
})
