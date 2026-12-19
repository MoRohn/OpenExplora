import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { queue, worker } from '../engine/queue.mjs'
import { directive, pack, verify, hash } from '../engine/record.mjs'
import { role, forecastInput } from '../engine/predictions.mjs'
import { infer } from '../web/plans.js'
import { cadence, discrepancy } from '../web/discovery-fixtures.js'
import { documents } from '../web/outputs.js'
import { story } from '../web/exhibit.js'
const input = (fixture, settings = {}) => ({
  ...fixture,
  plan: { ...infer(fixture.question, fixture.sources), ...settings },
})
function archive(t, demo = false) {
  const folder = mkdtempSync(join(tmpdir(), 'oe-discovery-'))
  let db = queue(folder, 'test', demo)
  t.after(() => {
    db.close()
    rmSync(folder, { recursive: true, force: true })
  })
  return {
    db,
    reopen() {
      db.close()
      db = queue(folder, 'test', demo)
      return db
    },
  }
}
async function finish(q, id) {
  for (let i = 0; i < 7 && q.get(id).status === 'queued'; i++) await q.tick()
  const r = q.get(id)
  assert.equal(r.status, 'complete', r.reason)
  const pkg = pack(r)
  for (const [, id] of story(pkg.story, pkg.challenge).matchAll(/data-evidence="([^"]+)"/g))
    assert(
      pkg.story.exhibits.some((e) => e.id === id),
      id,
    )
  return pkg
}

test('calibration contract, held-out scores, proof and boundary survive a restart', async (t) => {
  const a = archive(t)
  const { id } = a.db.create(input(cadence))
  await a.db.tick()
  const data = forecastInput(a.db.get(id), new Date().toISOString())
  assert.deepEqual(
    data.dev.zero.map((x) => x.drifts),
    [[0], [0]],
  )
  assert.deepEqual(Object.keys(data).sort(), ['at', 'dev', 'plan', 'question', 'sources'])
  await a.db.tick()
  const frozen = a.db.get(id).steps[1].artifact
  assert.deepEqual(frozen.protocol.selected.predicted, [30, 10])
  assert.equal(frozen.protocol.contributes, false)
  assert.deepEqual(frozen.protocol.link.pair, [0, 2])
  a.db.control(id, 'pause')
  const db = a.reopen()
  assert.equal(await db.tick(), undefined)
  db.control(id, 'resume')
  const pkg = await finish(db, id)
  const r = pkg.record
  assert.deepEqual(r.steps[1].artifact, frozen)
  assert.deepEqual(
    pkg.story.schedules.map((x) => x.scores),
    [
      [60, 10, 60],
      [30, 60, 10],
      [50, 50, 50],
    ],
  )
  assert.deepEqual(pkg.story.schedules[2].offsets, [0, 0, 2, 4, 1, 3])
  assert.equal(r.steps[3].artifact.ties, 96)
  assert.equal(r.steps[3].artifact.count, 7776)
  assert.deepEqual(
    pkg.story.tests.map((x) => x.worst),
    [30, 40],
  )
  assert.equal((await worker('verify', pkg)).verified, 5)
  assert.ok(documents(pkg)['detection.csv'])
  assert.equal(db.knowledge.related('optimized').length, 0)
  assert.equal(db.create(input(cadence)).repeatStudy, true)
  frozen.protocol.claim = 'Edited'
  r.steps[1].artifact = frozen
  frozen.seal = hash(JSON.stringify(frozen.protocol))
  assert.throws(() => verify(pack(r)), /Experiment differs/)
})
test('different clock, source removal, shuffled pairing and false analogies', async (t) => {
  const { db } = archive(t)
  for (const [n, match] of [
    [3, 'off'],
    [4, 'shuffle'],
    [5, 'full'],
  ]) {
    const f = structuredClone(cadence)
    f.question = 'Will a different read phase matter?'
    f.sources[0].text = f.sources[0].text.replace('6 × 10', n + ' × 7')
    if (n === 5) f.sources[2].text = 'An irregular strobe never makes the rotor stationary.'
    const { id } = db.create(input(f, { match }))
    const pkg = await finish(db, id)
    assert.deepEqual(pkg.story.protocol.link.pair, [])
    assert.equal(pkg.record.steps[3].artifact.count, n ** (n - 1))
    assert.equal(verify(pkg).verified, 5)
  }
  assert.equal(role({ ...cadence.sources[2], kind: 'Prior computation' }), null)
  for (const text of ['Cadence 6 × 50', 'Cadence 7 × 10', 'unrecognized'])
    assert.throws(() =>
      directive({ ...input(cadence), sources: [{ ...cadence.sources[0], text }] }),
    )
})
test('real archive extraction, paired counterfactual, revised holdout, rollback and quarantine', async (t) => {
  const source = JSON.parse(readFileSync('docs/measurements.json')).holdout
  for (const line of discrepancy.sources[0].text.split('\n').slice(2)) {
    const [c, k, n, size, hits] = line.split(',').map(Number)
    const row = source.find((x) => x.capacity === c && x.limit === k)
    assert.deepEqual(
      [row.space, row.firstFailureSize, Math.round(row.randomHitRate * 100)],
      [n, size, hits],
    )
  }
  const { db } = archive(t)
  const { id } = db.create(input(discrepancy))
  const pkg = await finish(db, id)
  const { record: r, story: s } = pkg
  assert.ok(s.protocol.contributes)
  assert.deepEqual(
    s.rows.map((x) => x.added),
    [291, 435, 608],
  )
  assert.deepEqual(
    s.nearby.map((x) => x.actual),
    ['equal', 'fewer'],
  )
  assert.deepEqual(
    s.confirmation.map((x) => x.removed),
    [27, 49],
  )
  assert.equal(r.steps[4].artifact.protocol.prior, r.steps[1].artifact.seal)
  assert.ok(s.revisionPassed)
  assert.equal(JSON.parse(documents(pkg)['prediction.json']).length, 2)
  assert.deepEqual(
    pkg.challenge.costs.map((x) => x.removedAtSameCost),
    [0, 0, 27, 49],
  )
  assert.equal(
    pkg.challenge.costs.reduce((s, x) => s + x.fewerBoxes, 0),
    0,
  )
  assert.match(documents(pkg)['box-cost.csv'], /raisedOptimum/)
  assert.match(documents(pkg)['paired.csv'], /outside free/)
  assert.equal((await worker('verify', pkg)).verified, 6)
  const trial = await worker('qualify', r)
  assert.equal(trial.accepted, true)
  db.knowledge.remember(id, trial)
  assert.deepEqual(db.knowledge.recall('packing').source, r.sources[1])
  assert.equal(db.knowledge.recall('timing'), null)
  db.knowledge.remember(id, null)
  assert.equal(db.knowledge.recall('packing'), null)
  assert.equal(db.knowledge.related('reversed').length, 0)
  r.steps[5].artifact.confirmation[0].tight++
  assert.throws(() => verify(pack(r)), /Experiment differs/)
})
test('public runs still require consent and cannot qualify or recall private methods', async (t) => {
  const { db } = archive(t, true)
  assert.throws(() => db.create(input(cadence), 'test'), /Confirm public/)
  const { id } = db.create({ ...input(cadence), consent: true }, 'test')
  const pkg = await finish(db, id)
  assert.equal(pkg.story.visibility, 'public')
  assert.throws(() => db.knowledge.remember(id, { accepted: true }))
  assert.equal(db.knowledge.recall('packing'), null)
  assert.equal(db.knowledge.related('wheel').length, 0)
})
