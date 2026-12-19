import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { queue, worker } from '../engine/queue.mjs'
import { pack, verify, hash } from '../engine/record.mjs'
import { infer } from '../web/plans.js'
import { ground } from '../engine/figure.mjs'
import { story } from '../web/exhibit.js'
function example(a, b) {
  const bytes = Buffer.alloc(16384, 255)
  for (const [offset, y] of [
    [16, a],
    [80, b],
  ])
    if (y !== null) bytes.fill(0, 128 * y + offset, 128 * y + offset + 12)
  const sources = [
    { label: 'Plot', kind: 'Plot region', locator: 'Whole image', text: bytes.toString('base64') },
  ]
  const question = 'Which mark reaches higher?'
  return { question, sources, plan: { ...infer(question, sources), brief: true } }
}
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'oe-private-'))
  const q = queue(dir, 'test', false, { pressure: () => '' })
  t.after(() => {
    q.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return {
    dir,
    q,
    async run(x) {
      const { id } = q.create(x)
      for (let i = 0; await q.tick(); i++) assert(i < 20)
      const r = q.get(id)
      assert.equal(r.status, 'complete', r.reason)
      verify(pack(r))
      return r
    },
  }
}
test('a model changes the first inspection and cannot overrule the pixel check', async (t) => {
  const h = setup(t),
    x = example(44, 5)
  x.plan.policy = {
    action: 'A',
    version: '0'.repeat(64),
    prompt: 'a'.repeat(64),
    ms: 1,
    peak: 50,
    tokens: 123,
    probability: [0.6, 0.3, 0.1],
  }
  const r = await h.run(x)
  assert.equal(r.steps[0].artifact.side, 0)
  assert.equal(r.steps[1].artifact.correct, false)
  assert.equal(r.steps[1].artifact.choice, 'B')
  assert.match(story(pack(r).story), /overturned/)
  const forged = pack(r)
  forged.record.steps.at(-1).artifact.choice = 'A'
  forged.sha256 = hash(JSON.stringify(forged.record))
  await assert.rejects(worker('verify', forged))
  assert.equal(ground(example(null, 18).sources[0].text).choice, 'C')
  assert.equal(ground(example(22, 20).sources[0].text).choice, 'C')
  assert.throws(() => ground('malformed'))
})
test('a private learning window is deduplicated, stays quarantined and is revoked by withdrawal', async (t) => {
  const { q, dir, run } = setup(t)
  const a = await run(example(9, 70))
  const ledger = q.lessons
  assert.equal(ledger.status().enabled, false)
  assert.equal(ledger.inspect((await run(example(9, 70))).id).state, 'duplicate')
  for (const y of [14, 44, 70]) await run(example(y, 50))
  const w = ledger.reserve()
  assert.deepEqual(ledger.reserve(), w)
  assert.equal(JSON.parse(w.inputs).length, 4)
  assert(ledger.finish(w, { heldOut: 1 }))
  assert(!ledger.finish(w, { heldOut: 1 }))
  assert.equal(ledger.status().last.state, 'quarantined')
  const path = join(dir, 'private', w.id)
  mkdirSync(path, { recursive: true })
  writeFileSync(join(path, 'candidate.safetensors'), 'test')
  q.remove(a.id, true)
  assert(!existsSync(path))
  assert.equal(ledger.status().last.state, 'revoked')
  assert.equal(ledger.status().counts.eligible, 3)
  assert.throws(() => q.create(example(9, 70)))
})
test('owner exclusions persist, public demo never trains', async (t) => {
  const { q, run } = setup(t)
  const first = await run(example(39, 30))
  q.lessons.revoke(first.id)
  const clone = await run(example(39, 30))
  assert.equal(q.lessons.inspect(clone.id).state, 'excluded')
  const dir = mkdtempSync(join(tmpdir(), 'oe-no-training-'))
  const demo = queue(dir, 'test', true)
  try {
    assert.equal(demo.lessons, null)
    assert.throws(() => demo.create({ ...example(4, 30), consent: true }))
  } finally {
    demo.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
test('private replay retracts descendants, including failed controller arms', async (t) => {
  const { q, run } = setup(t),
    ledger = q.lessons
  let original, prior
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 4; j++) {
      const r = await run(example(i * 4 + j + 10, 53))
      original ||= r
    }
    const w = ledger.reserve()
    assert.equal(JSON.parse(w.inputs)[0].controller, prior)
    ledger.finish(w, { role: 'plot', acceptedForReplay: i !== 1 })
    prior = w.id
  }
  ledger.revoke(original.id)
  assert.equal(ledger.status().last.state, 'revoked')
  assert.equal(ledger.status().counts.eligible, 11)
  assert.equal(JSON.parse(ledger.reserve().inputs)[0].parent, undefined)
})
test('the reading controller scores recomputed source chains once and forgets withdrawals', async (t) => {
  const { q } = setup(t)
  const { initial } = await import('../web/research-fixtures.js')
  const x = { ...initial, plan: { ...infer(initial.question, initial.sources), brief: true } }
  const ledger = q.lessons
  ledger.set('enabled', 'yes')
  const model = {
    strategy: 'direct',
    attempts: [{ answer: { direction: 'rise', cause: 'unknown', refs: [3, 4, 5, 7] } }],
  }
  const { id } = q.create(x, '', model)
  while (await q.tick()) {}
  const r = q.get(id)
  verify(pack(r))
  assert.equal(r.status, 'complete')
  assert.equal(ledger.review().arms[0].mean, 1)
  assert.equal(ledger.review().choice, 'coverage')
  ledger.ingest(r)
  assert.equal(ledger.review().arms[0].n, 1)
  ledger.revoke(id)
  assert.equal(ledger.review().arms[0].n, 0)
  assert.equal(ledger.review().choice, 'direct')
})
test('a pair and three plots cannot silently enter a mixed training window', async (t) => {
  const { q, run } = setup(t)
  for (const y of [6, 17, 45]) await run(example(y, 78))
  const sources = [
    { text: 'Day,Site,mass\n1,A,10\n2,B,9', kind: 'Text', label: 'Test', locator: 'Here' },
  ]
  const question = 'Which site had the higher average?'
  await run({
    question,
    sources,
    plan: { ...infer(question, sources), method: 'table', brief: true },
  })
  assert.equal(q.lessons.status().counts.eligible, 4)
  assert.equal(q.lessons.status().available, false)
  assert.equal(q.lessons.reserve(), undefined)
})

test('the coverage strategy cannot cite material outside its context or expose a direction', async () => {
  const { coverageReview } = await import('../engine/context.mjs')
  const prompt = coverageReview(
    { route: { site: 3, register: 9, table: 7 }, quality: [8, 11], crosswalk: { link: 13 } },
    [3, 7, 8],
  )
  assert.match(prompt, /"instrument":\[3\]/)
  assert.match(prompt, /"coverageAndCorrections":\[8\]/)
  assert.doesNotMatch(prompt, /9|11|13|rise|fall/)
})
test('the checker overrides all four near-tie choices in the boundary study', async (t) => {
  const { readFileSync } = await import('node:fs')
  const cases = JSON.parse(readFileSync('docs/learning/boundaries.json'))
  const { run } = setup(t)
  let overturned = 0
  for (const r of cases) {
    // Endpoint-equivalent strips isolate the threshold from the drawing style.
    const x = example(r.left, r.right)
    assert.equal(ground(x.sources[0].text).choice, r.expected)
    if (r.action === r.expected) continue
    x.plan.policy = {
      action: r.action,
      version: '0'.repeat(64),
      prompt: 'a'.repeat(64),
      ms: 1,
      peak: 0,
      tokens: r.outputTokens,
      probability: [...'ABC'].map((k) => Number(k === r.action)),
    }
    const checked = await run(x)
    assert.equal(checked.steps.at(-1).artifact.choice, 'C')
    assert.equal(checked.steps.at(-1).artifact.correct, false)
    overturned++
  }
  assert.equal(overturned, 4)
})
