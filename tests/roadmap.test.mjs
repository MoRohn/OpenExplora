import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { history, old, sheet, amendment } from '../evals/roadmap/history.mjs'
import { parseRegister, decide } from '../engine/register.mjs'
import { playbook, inspectionPlan } from '../engine/playbook.mjs'
import { contextFor, validateReading } from '../engine/context.mjs'
import { lookupTerms } from '../engine/library.mjs'
test('ten roadmap boundaries and 1000 eligible occurrences', () => {
  execFileSync(process.execPath, ['evals/roadmap/probe.mjs', '--strict'])
  const terms = lookupTerms('filler '.repeat(30) + 'T-43/A.7 2026-12-15 not "Blue Ridge" kWh')
  for (const key of ['t-43/a.7', '2026-12-15', 'not', 'blue ridge', 'kwh'])
    assert.ok(terms.tokens.includes(key))
})
test('queued correction, restart, rollback, reingestion and historical scope', () => history(10))
test('half-open rule intervals, same-scope alternatives, and incomplete rows', () => {
  const make = (...texts) =>
    texts.map((s, id) => ({ ...parseRegister(s), id, digest: s, excerpt: s }))
  const t = '2026-12-15'
  const both = make(sheet, old, amendment.replace('14.', '14 until 2026-12-15.'))
  assert.equal(decide(both, t).result.percent, 0)
  const same = make(sheet, old, amendment, amendment.replace('Discard', 'Exclude'))
  const a = decide(same, t)
  const plan = inspectionPlan(a, same)
  assert.equal(plan.required[1].any.length, 2)
  assert.equal(plan.proof.length, 2)
  assert.ok(!plan.top.includes(1))
  assert.equal(plan.selected, 'policy')
  assert.equal(decide(same.slice(0, 3), t).result.percent, -50)
  assert.equal(decide(make(sheet, amendment.replace('T43', 'M15')), t).result, null)
  assert.equal(decide(make(sheet, sheet.replace('6,final', '8,final'), old), t).result, null)
  assert.equal(
    decide(make(sheet.replace('6,final', '6,provisional'), amendment), t).result.direction,
    'unknown',
  )
  assert.throws(() => parseRegister(sheet.replace('2026-12-15', '2026-02-30')))
})
test('changing the packed text or trace invalidates an otherwise valid citation', () => {
  const lines = Array(120).fill('The standard inspection continued.')
  for (const verb of ['Discard', 'Include']) {
    const text = lines.toSpliced(60, 0, verb + ' provisional observations.').join('\n')
    const ctx = contextFor(
      { question: 'Which reading?', sources: [{ text, label: 'Note', locator: 'page 1' }] },
      [0],
    )
    assert.ok(ctx.instruction.includes(verb + ' provisional observations.'))
    const answer = { refs: [0], cause: 'unknown', direction: 'unknown' }
    validateReading(answer, ctx)
    assert.throws(() =>
      validateReading(answer, { ...ctx, instruction: ctx.instruction.replace(verb, 'Omit') }),
    )
    ctx.packet.included.pop()
    assert.throws(() => validateReading(answer, ctx))
  }
})
test('idle playbook separates scopes, stays in shadow and forgets derivatives', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(
    "CREATE TABLE training_control(k TEXT,v TEXT);INSERT INTO training_control VALUES('enabled','yes')",
  )
  const book = playbook(db)
  for (const scope of ['A', 'B', 'C', 'D']) {
    const evidence = [sheet, old].map((s, id) => ({
      ...parseRegister(s.replaceAll('T43', scope)),
      id,
      excerpt: s,
    }))
    const r = decide(evidence, '2026-12-15')
    book.observe({ ...r, evidence, search: inspectionPlan(r, evidence) }, 1)
  }
  assert.equal(book.maintain(), true)
  assert.equal(book.status().held, 2)
  assert.equal(book.status().status, 'shadow')
  assert.equal(book.due(), false)
  book.forget('B')
  assert.equal(book.status(), null)
  db.close()
})
