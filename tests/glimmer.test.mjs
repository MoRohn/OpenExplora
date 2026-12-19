import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { spec } from '../engine/model.mjs'
import { policyVersion, evidenceRequest, failure } from '../engine/requests.mjs'
import { checkedReading, supportsReading } from '../engine/observation-claim.mjs'
import { roleOf, traceOf } from '../web/provenance.js'
import { draft } from '../web/outputs.js'
import { pack, verify, directive } from '../engine/record.mjs'
import { infer } from '../web/plans.js'
import { observe } from '../engine/observe.mjs'
const q = 'What is the corrected flow in the notebook?'
const source = (text) => ({ text, label: 'Trial 7', locator: 'Appendix', kind: 'Lab log' })
const text =
  '2026-02-01 flow = +3 mL/s\n' +
  'Instrument idle.\n'.repeat(200) +
  'Correction 2026-02-03 flow = -4 mL/s'
const evidence = [source(text)]
function input(sources = evidence) {
  return directive({ sources, question: q, plan: { ...infer(q, sources), brief: true } })
}
const answer = { value: '-4', unit: 'mL/s', source: 0 }
test('a late signed correction remains whole with source and line identifiers', () => {
  const d = input()
  assert.ok(supportsReading(d))
  assert.throws(() => JSON.parse(JSON.stringify(d).slice(0, 2600)))
  for (const task of ['intake', 'propose']) {
    const { instruction } = evidenceRequest(d, task)
    const data = JSON.parse(instruction.split('\n').at(-1))
    assert.equal(data.question, q)
    assert.equal(data.records[0].rows.at(-1)[0], 202)
    assert.ok(instruction.includes('-4 mL/s'))
  }
  assert.throws(() => evidenceRequest({ question: q, sources: [source('a'.repeat(30001))] }))
})
test('whole-source validation rejects stale dates, wrong units, signs and citations', () => {
  assert.equal(checkedReading(input(), answer).line, 202)
  for (const delta of [
    { value: '4' },
    { source: 1 },
    { unit: 'L/s' },
    { value: '+3' },
    { unsupported: true },
  ])
    assert.equal(checkedReading(input(), { ...answer, ...delta }), null)
  for (const row of [
    '2026-02-03 flow = 5 mL/s',
    '2026-02-30 flow = 9 mL/s',
    '2026-03-03 flow = 4 g',
    'Correction withdrawn.',
  ]) {
    const d = input([source(text + '\n' + row)])
    assert.equal(checkedReading(d, answer), null)
    assert.deepEqual(checkedReading(d, { unknown: true }), { unknown: true })
  }
  assert.equal(checkedReading(input(), { unknown: true }), null)
})
test('checked findings survive replay and reject re-sealed invented readings', () => {
  const r = {
    ...input(),
    id: randomUUID(),
    status: 'complete',
    visibility: 'local',
    steps: [],
    model: { spec, task: 'intake', verdict: 'accepted', reading: checkedReading(input(), answer) },
  }
  do {
    r.steps.push(observe(r))
  } while (!r.steps.at(-1).done)
  const pkg = pack(r)
  verify(pkg)
  assert.equal(pkg.story.exhibits.filter((e) => e.body.includes('Correction 2026-02-03')).length, 1)
  assert.match(pkg.story.title, /-4 mL\/s/)
  assert.match(draft(pkg), /Meta’s Muse Glimmer/)
  r.model.reading.value = '3'
  assert.throws(() => verify(pack(r)), /Reading differs/)
})
test('only recorded participation receives credit, including historical and rejected work', () => {
  assert.equal(roleOf({}), '')
  assert.equal(roleOf({ parent: 'ancestor' }), '')
  assert.equal(roleOf({ visibility: 'public', model: { spec, output: {} } }), '')
  assert.match(roleOf({ model: { spec, attempts: [{ valid: false }] } }), /rejected/)
  assert.match(
    roleOf({ model: { spec, attempts: [{ valid: false }, { valid: true }] } }),
    /second attempt/,
  )
  assert.match(roleOf({ model: { inherited: 'origin' } }), /origin.*No new/)
  for (const reason of ['busy', 'timeout', 'context', 'cancelled', 'invalid', 'incomplete'])
    assert.match(roleOf({ model: { unavailable: true, reason } }), /No AI answer/)
  assert.equal(failure(Object.assign(Error(), { code: 'timeout' })), 'timeout')
  const m = {
    policy: policyVersion,
    spec,
    usage: { metrics: [{ inputTokens: 8, outputTokens: 2 }] },
    instruction: 'never log this',
    output: { hypothesis: 'private result' },
  }
  assert.match(roleOf({ model: m }), /Meta’s Muse Glimmer/)
  assert.equal(traceOf({ model: m }).inputTokens, 8)
  assert.doesNotMatch(JSON.stringify(traceOf({ model: m })), /private result|never log/)
})
test('checkpoint credit matches the installation pin and README', () => {
  const readme = readFileSync('README.md', 'utf8')
  assert.equal(spec.author, 'Meta')
  assert.ok(readme.includes(spec.repo + '/tree/' + spec.revision))
  assert.ok(readme.includes(spec.repo + '/blob/' + spec.revision + '/' + spec.licenseFile))
})
import { matchesRegion } from '../engine/figure.mjs'
import { resident } from '../engine/resident.mjs'
test('optional RGB hints must match the archived luminance sample and comparison', () => {
  const plane = Buffer.alloc(128 * 128, 255).toString('base64')
  const rgb = Buffer.alloc(384 * 384 * 3, 255)
  assert.ok(matchesRegion(plane, rgb.toString('base64')))
  for (let i = 0; i < 3; i++) rgb.fill(0, 384 * 3 * i, 384 * 3 * i + 90)
  for (let i = 33; i < 36; i++) rgb.fill(0, 384 * 3 * i + 750, 384 * 3 * i + 840)
  assert.ok(!matchesRegion(plane, rgb.toString('base64')))
  assert.ok(!matchesRegion(plane, rgb.fill(0).toString('base64')))
  assert.ok(!matchesRegion(plane, 'x'))
})
test('memory pressure refuses a new review before starting a worker', async () => {
  const w = resident('./missing-environment', spec.revision, 90000, () => true)
  await assert.rejects(w.read({ text: 'test', limit: 128 }), { code: 'pressure' })
  assert.equal(w.loaded(), false)
  assert.match(roleOf({ model: { unavailable: true, reason: 'pressure' } }), /memory/)
})
