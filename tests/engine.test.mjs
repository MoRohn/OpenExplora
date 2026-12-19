import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { samples, infer } from '../web/plans.js'
import { observe } from '../engine/observe.mjs'
import { checkLevel } from '../engine/check.mjs'
import { pack, verify, directive } from '../engine/record.mjs'
import { queue } from '../engine/queue.mjs'
import { assistant, spec } from '../engine/model.mjs'
import { extractPage, external, retrieve } from '../engine/links.mjs'
import { randomUUID } from 'node:crypto'
function input(i = 0, plan = {}) {
  const { question, sources } = samples[i]
  return {
    question,
    sources: structuredClone(sources),
    plan: { ...infer(question, sources), ...plan },
  }
}
function compute(d) {
  const r = { id: randomUUID(), ...directive(d), steps: [], status: 'complete' }
  do {
    r.steps.push(observe(r))
  } while (!r.steps.at(-1).done)
  return r
}
test('calibration, first failing size, independently counted, sampling risk', () => {
  const r = compute(input()),
    levels = r.steps.slice(0, -1).map((s) => s.artifact)
  assert.equal(
    levels.slice(0, 5).reduce((a, l) => a + l.cases, 0),
    3002,
  )
  assert.deepEqual(
    levels.map((l) => l.failures.length),
    [0, 0, 0, 0, 0, 4],
  )
  const sixth = levels[5]
  assert.equal(sixth.cases, 5005)
  assert.deepEqual(sixth.witness, {
    list: [6, 5, 3, 2, 2, 2],
    baseline: [[6, 3], [5, 2, 2], [2]],
    optimal: [
      [6, 2, 2],
      [5, 3, 2],
    ],
  })
  let miss = 1
  for (let i = 0; i < 100; i++) miss *= (5001 - i) / (5005 - i)
  assert.equal((100 * miss).toFixed(2), '92.24')
  assert.equal(verify(pack(r)).cases, 8007)
  sixth.witness.optimal[0][1] = 9
  assert.throws(() => checkLevel(r.plan, sixth))
})
test('permutation, changed limit and true bounded claim', () => {
  const r = compute(input(0, { weights: [2, 2, 6, 2, 5, 3], limit: 2 }))
  assert.equal(r.steps[0].artifact.witness.optimal.length, 3)
  assert.equal(compute(input(0, { max: 5 })).steps.at(-1).artifact.count, 3002)
  assert.throws(() => compute(input(0, { weights: [1.1] })))
})
test('forged claim with recomputed checksum and byte corruption both rejected', () => {
  const r = compute(input(0, { capacity: 3 }))
  const pkg = pack(r)
  r.steps[0].observation = 'fake'
  assert.throws(() => verify(pkg), /checksum/i)
  assert.throws(() => verify(pack(r)), /differs/)
  const e = compute(input(2))
  e.sources[0].text = 'replacement'
  assert.throws(() => verify(pack(e)), /hash|Evidence incomplete/)
})
test('contradiction, quote reuse, unresolved claim, conflicting units and table transcription errors', () => {
  const d = input(2)
  d.sources.push({ ...d.sources[0] })
  const r = compute(d)
  assert.equal(r.steps[0].artifact.refs[0].copies.length, 1)
  assert.equal(r.steps[1].artifact.dispute, true)
  d.sources = []
  assert.match(compute(d).steps[0].observation, /no source/)
  d.sources = [{ ...samples[2].sources[0], text: '25 kg. 25 lbs.' }]
  assert.equal(compute(d).steps[1].artifact.units.length, 2)
  const t = input(1)
  assert.equal(compute(t).steps[1].artifact.overlap, true)
  t.sources[0].text = t.sources[0].text.replace(',20', ',2O.0')
  assert.match(compute(t).steps[0].observation, /cannot/)
})
test('smaller proxy drops contradiction despite perfect development recall', () => {
  const r = compute(input(0, { method: 'retrieval' }))
  assert.equal(r.steps[1].artifact.recall, 1)
  assert.equal(r.steps.at(-1).artifact.passed, false)
  assert.equal(r.steps.at(-1).artifact.chosen.missed, 1)
})
test('public articles selectable, private and deleted material unavailable', async () => {
  assert.deepEqual(extractPage('<article>A</article><article>B</article>'), ['A', 'B'])
  assert.deepEqual(extractPage(''), [''])
  for (const s of ['10.0.0.1', '127.0.0.1', '169.254.1.1', '::1', '192.168.0.1'])
    assert.equal(external(s), false)
  await assert.rejects(retrieve('https://127.0.0.1'))
})
function temp(t) {
  const path = mkdtempSync(join(tmpdir(), 'oe-'))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return path
}
test('SQLite restart resumes once from committed prefix, preserving parent', async (t) => {
  const path = temp(t)
  let db = queue(path, 'test')
  const r = db.create(input())
  await db.tick()
  db.close()
  db = queue(path, 'test')
  assert.equal(db.get(r.id).steps.length, 1)
  db.control(r.id, 'pause')
  await db.tick()
  assert.equal(db.get(r.id).steps.length, 1)
  db.control(r.id, 'resume')
  for (let j = 0; j < 6; j++) await db.tick()
  const saved = db.get(r.id)
  assert.equal(verify(pack(saved)).cases, 8007)
  const child = db.create({ ...input(0, { limit: 2 }), parent: r.id })
  db.control(child.id, 'stop')
  assert.equal(db.get(child.id).status, 'stopped')
  assert.deepEqual(db.get(r.id), saved)
  assert.equal(db.list('heaviest').length, 2)
  db.close()
})
test('failed public job stays archived, no private labels or owner tokens in public package', async (t) => {
  const dir = temp(t),
    db = queue(dir, 'v', true),
    d = { ...input(1), consent: true }
  assert.throws(() => db.create({ ...d, consent: false }, 'guest'))
  assert.throws(() => db.create({ ...d, question: 'my secret=private' }, 'guest'))
  const r = db.create({ ...d, metadata: 'never-save' }, 'owner-token')
  assert.throws(() => db.create(d, 'owner-token'))
  assert.throws(() => db.control(r.id, 'stop', 'different'))
  const old = process.cwd()
  try {
    process.chdir(dir)
    await db.tick()
  } finally {
    process.chdir(old)
  }
  assert.equal(db.get(r.id).status, 'failed')
  assert.doesNotMatch(JSON.stringify(db.get(r.id)), /owner-token|never-save/)
  db.close()
})
test('partial Glimmer downloads cannot run and removal preserves records', async (t) => {
  const root = temp(t),
    dir = join(root, 'local'),
    model = assistant(dir, join(root, 'muse'))
  const dest = join(root, 'muse', spec.revision)
  mkdirSync(dest, { recursive: true })
  writeFileSync(join(root, 'archive.sqlite'), 'untouched')
  writeFileSync(join(dest, 'model.pte.part'), 'foo')
  assert.equal(model.status().bytes, 3)
  await assert.rejects(model.run('propose', {}), /install/i)
  await model.run('remove')
  assert.equal(model.status().bytes, 0)
  assert.equal(readFileSync(join(root, 'archive.sqlite'), 'utf8'), 'untouched')
})
