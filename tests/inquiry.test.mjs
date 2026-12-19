import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { queue } from '../engine/queue.mjs'
import { parseInquiry, prepare, choose, trials, progress } from '../engine/inquiry.mjs'
import { problem, start, iterate, walk, next } from '../engine/inquiry-switch.mjs'
import { gradient, distribution, fit, initial } from '../engine/inquiry-policy.mjs'
import { pack, verify, hash } from '../engine/record.mjs'
import { documents } from '../web/outputs.js'
import { story } from '../web/exhibit.js'
import { input } from '../evals/roadmap/history.mjs'
const signal = (n = 0, last = '1') =>
  'Sample,Flux,Confirmed\n' +
  Array.from({ length: 12 }, (_, i) => [i, n + i, i === 11 ? last : +(i < 3)].join(',')).join('\n')
const designs =
  'Design,Cost kg,Speed,Minimize time\n' +
  [7, 6, 5, 8, 4, 3, 3, 5].map((v, i) => [i, i + 1, i, v].join(',')).join('\n')
test('first choices cannot read future labels and rewards require complete reviews', () => {
  const d = parseInquiry([{ text: signal() }])
  const p = prepare('', d)
  assert.ok(!('answers' in p))
  const flipped = trials(
    p,
    d.answers.map((v) => 1 - v),
  )
  for (const [j, r] of trials(p, d.answers).entries()) {
    assert.equal(r.path[0].i, flipped[j].path[0].i)
    assert.equal(new Set(r.path.map((v) => v.i)).size, p.budget)
    for (const [k, v] of r.path.entries()) assert.equal(choose(p, r.path.slice(0, k), j), v.i)
  }
  assert.throws(() => trials(p, [null]), /missing/)
  assert.throws(() => parseInquiry([{ text: signal().replace('2,2,1', '2,1,1') }]), /Repeated/)
  const x = parseInquiry([{ text: designs }])
  const value = progress(prepare('', x), x.answers)
  assert.equal(value([{ i: 5, y: 3 }]), 15 / (1 + 2 + 3 + 3 + 4 + 5 + 5 + 5))
  assert.equal(value(x.answers.map((y, i) => ({ i, y }))), 1)
})
test('exact expected reward derivative and recursive rate adjustment', () => {
  const r = { group: 'g', x: [1, 0.2, 0, 0.6, 0.3, 0.2], rewards: [0, 0, 0, 1, 0.2, 0.3, 0.4, 0.5] }
  const state = initial('signals'),
    g = gradient(state.w, r)
  const f = (eps) => {
    const w = structuredClone(state.w)
    w[3][1] += eps
    return distribution(w, r.x).reduce((s, p, i) => s + p * r.rewards[i], 0)
  }
  assert.ok(Math.abs(g[3][1] - (f(1e-5) - f(-1e-5)) / 2e-5) < 1e-8)
  assert.notDeepEqual(fit(state, [r]).rate, fit(state, [r], 'fixed').rate)
  const v = problem({ text: signal(), question: 'which?' }, 'signals')
  const a = start('signals')
  assert.equal(next(a, v.p, [{ i: 0, y: 1 }]).phase, 2)
  assert.equal(next(a, v.p, [{ i: 0, y: 0 }]).phase, 1)
  const flat = problem({ text: designs.replace(/,\d$/gm, ',5'), question: 'which?' }, 'designs')
  const before = start('designs')
  const u = iterate(before, [flat], [flat], [], 'recursive')
  assert.equal(u.accepted, false)
  assert.deepEqual(u.state, before)
  assert.equal(walk(before, flat).yield, 0)
})
test('private learning, withdrawal, reversible exports and source overlap', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'inquiry-'))
  const q = queue(dir, 'local', false, { pressure: () => '' })
  t.after(() => {
    q.close()
    rmSync(dir, { recursive: true, force: true })
  })
  async function run(text, question = 'Which samples?', kind = 'Table') {
    const draft = input([text], question, kind)
    assert.equal(draft.plan.method, 'inquiry')
    const { id } = q.create(draft)
    while (await q.tick()) {}
    const r = q.get(id)
    assert.equal(r.status, 'complete', r.reason)
    const pkg = pack(r)
    verify(pkg)
    return pkg
  }
  await run(signal())
  assert.deepEqual(q.lessons.status().inquiry.families, [])
  q.lessons.set('enabled', 'yes')
  const partial = await run(signal(1, '?'))
  assert.equal(partial.challenge, null)
  const open = await run(
    Array.from({ length: 9 }, (_, i) => 'Example <img> excerpt ' + i).join('\n'),
    'Which passages explain these excerpts?',
  )
  assert.doesNotMatch(story(open.story), /<img>/)
  const table = documents(open)['review.csv']
  const again = await run(table)
  assert.equal(again.story.decision.artifact.kind, 'papers')
  const design = await run(designs, 'Which prototype?', 'Synthetic')
  assert.deepEqual(design.story.decision.artifact.targets, [0, 1, 2, 4, 5])
  assert.equal(q.lessons.inspect(design.record.id).state, 'excluded')
  const a = await run(signal(100))
  const repeat = await run(signal(101))
  assert.equal(q.lessons.inspect(repeat.record.id).state, 'duplicate')
  for (const n of [200, 300, 400]) await run(signal(n))
  assert.ok(q.lessons.status().inquiry.due)
  assert.ok(q.lessons.optimize())
  assert.equal(q.lessons.status().inquiry.families[0].windows, 1)
  assert.equal(documents(a)['inspections.csv'].trim().split('\n').length, 25)
  a.record.steps[1].artifact.all[0].reward += 1
  a.sha256 = hash(JSON.stringify(a.record))
  assert.throws(() => verify(a))
  q.lessons.revoke(a.record.id)
  assert.deepEqual(q.lessons.status().inquiry.families, [])
})
