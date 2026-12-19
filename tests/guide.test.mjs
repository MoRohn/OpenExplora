import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  directionNote,
  guidance,
  routePlan,
  routesFor,
  tierFor,
  withDirection,
} from '../web/guide.js'
import { samples } from '../web/plans.js'
import { fieldStudies } from '../web/field-studies.js'
import { cadence, discrepancy } from '../web/discovery-fixtures.js'
import { initial, revised, transfer } from '../web/research-fixtures.js'
import { stages } from '../web/continuous-fixtures.js'
import { directive } from '../engine/record.mjs'
test('examples select their checked operations with no method entry', () => {
  const cases = [
    ...samples,
    initial,
    revised,
    transfer,
    cadence,
    discrepancy,
    ...stages,
    ...fieldStudies,
  ]
  const expected =
    'packing table evidence transit matched retrieval matched research research research discovery discovery table evidence evidence outlook discovery procedure outlook outlook outlook outlook outlook procedure'.split(
      ' ',
    )
  assert.equal(cases.length, expected.length)
  for (const [i, { question, sources }] of cases.entries()) {
    const plan = withDirection(routePlan(question, sources), 'deep')
    assert.equal(plan.method, expected[i], question)
    assert.ok(guidance(question, plan, sources)?.length)
    const d = directive({ question, sources, plan: { ...plan, brief: true } })
    assert.equal(d.plan.method, expected[i])
    assert.equal(d.plan.depth, 'deep')
  }
})
test('depth is separate from the method, enforces consistent recurrence and respects public limits', () => {
  const { question, sources } = samples[5],
    p = routePlan(question, sources)
  assert.equal(tierFor(p), 'deep')
  for (const [depth, seconds, mode] of [
    ['focused', 30, 'once'],
    ['deep', 90, 'once'],
    ['ongoing', 90, 'keep'],
  ]) {
    const plan = withDirection(p, depth)
    assert.equal(plan.method, 'retrieval')
    assert.equal(plan.seconds, seconds)
    assert.equal(plan.mode, mode)
    assert.equal(tierFor(plan), depth)
    assert.throws(() =>
      directive({ question, sources, plan: { ...plan, mode: mode === 'once' ? 'keep' : 'once' } }),
    )
  }
  assert.equal(withDirection({ ...p, mode: 'idle' }, 'ongoing').mode, 'idle')
  const preview = withDirection(p, 'ongoing', true)
  assert.equal(preview.mode, 'once')
  assert.equal(preview.seconds, 60)
  assert.equal(preview.depth, 'deep')
  assert.equal(directive({ question, sources, plan: p }).plan.depth, undefined)
})
test('route based on evidence shape and user intent, never arbitrary numeric targets', () => {
  const source = (text) => [{ text, kind: 'Table', locator: 'Sheet 1', label: 'Observations' }]
  const rows = source('Mass,ID,Treatment,Height\n20,1,A,50\n18,2,B,51\n19,3,B,53')
  const q = 'Compare height by treatment.'
  const a = routePlan(q, rows)
  assert.deepEqual([a.method, a.group, a.value], ['table', 3, 4])
  assert.deepEqual(routesFor(q, rows, a), ['table'])
  assert.equal(routePlan('Which treatment worked?', rows).method, 'evidence')
  for (const q of [
    'Train a model to predict height',
    'What is median height?',
    'What is the correlation between height and mass?',
  ])
    assert.equal(routePlan(q, rows).method, 'evidence')
  for (const text of [
    'Group,Value\nA,2\nB,NaN',
    'Group,Value\nA,2\nB,1,2',
    'Group,Value,Value\nA,2,3\nB,4,5',
    'Group,Value\nA,3\nB,4\nC,5',
  ])
    assert.equal(routePlan('Compare groups', source(text)).method, 'evidence')
  assert.equal(routePlan('Do these sources disagree?', rows).method, 'evidence')
  const q2 = 'What can we learn about height?'
  assert.deepEqual(routesFor(q2, rows, routePlan(q2, rows)), ['table', 'evidence'])
  assert.deepEqual(routesFor(q2, stages[0].sources, routePlan(q2, stages[0].sources)), ['table'])
  assert.equal(
    routePlan('Is the account credible?', source('Three boxes were lost in shipping.')).method,
    'evidence',
  )
  assert.equal(routePlan('Can we reduce text and retain citations?', []).method, 'retrieval')
})
test('in-depth summaries expose verified exceptions, never manufacture a challenge', () => {
  const pkg = { record: { plan: { depth: 'deep' } } }
  assert.equal(directionNote(pkg), undefined)
  pkg.challenge = { rows: [{ label: 'usual' }, { label: 'exception', changed: true }] }
  assert.equal(directionNote(pkg).example, 'exception')
  pkg.record.plan.depth = 'focused'
  assert.equal(directionNote(pkg), undefined)
})
