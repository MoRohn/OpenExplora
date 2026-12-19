import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { queue } from '../engine/queue.mjs'
import { verify, pack, hash } from '../engine/record.mjs'
import { infer } from '../web/plans.js'
import { documents } from '../web/outputs.js'
import { story } from '../web/exhibit.js'
const input = (question, ...texts) => ({
  question,
  sources: texts.map((text, i) => ({
    label: 'Extract ' + (i + 1),
    kind: 'Text',
    locator: 'Reviewed',
    text,
  })),
})
const question =
  'I run a small print shop. Would grouping jobs by paper help us meet more pickup deadlines? If there is a better order, give me one. Meeting deadlines matters most. If two schedules meet the same number, finish the whole batch as early as possible.'
const csv = 'Job,Paper,Minutes,Due\nA,X,3,15\nB,Y,4,15\nC,X,6,36\nD,Y,6,35\nE,X,6,30'
const note =
  'One printer handles one job at a time without interruption. All jobs are ready at opening. Times are in minutes from opening. The first paper load is free. Switching paper takes three minutes. Finishing exactly at the deadline counts. Current practice is the listed order.'
function store(t) {
  const dir = mkdtempSync(join(tmpdir(), 'oe-procedure-'))
  let q = queue(dir, 'test', false, { pressure: () => '' })
  t.after(() => {
    q.close()
    rmSync(dir, { recursive: true, force: true })
  })
  async function drain() {
    let n = 0
    while (await q.tick()) assert(++n < 32)
  }
  return {
    get q() {
      return q
    },
    drain,
    restart() {
      q.close()
      q = queue(dir, 'test', false, { pressure: () => '' })
    },
    async run(x, params = {}) {
      const { id } = q.create({ ...x, plan: { ...infer(x.question, x.sources), ...params } })
      await drain()
      const r = q.get(id)
      assert.equal(r.status, 'complete', r.reason)
      const pkg = pack(r)
      verify(pkg)
      story(pkg.story, pkg.challenge)
      documents(pkg)
      return pkg
    },
  }
}
test('an equal group mean does not answer a constrained ordering question', async (t) => {
  const a = await store(t).run(input(question, csv, note))
  assert.equal(a.record.plan.method, 'procedure')
  assert.deepEqual(
    a.record.steps.at(-1).artifact.result.options.map((x) => [x.late, x.elapsed]),
    [
      [1, 37],
      [1, 28],
      [0, 31],
    ],
  )
})
test('priority, cost, missing measurements and adjacent changes determine the work', async (t) => {
  const a = store(t)
  const solve = async (q, n, params) =>
    (await a.run(input(q, n, csv), params)).record.steps.at(-1).artifact.result
  const cost = await solve(question, note.replace('three', 'eight'))
  assert.deepEqual(
    cost.options.map((x) => [x.late, x.elapsed]),
    [
      [2, 57],
      [1, 33],
      [1, 33],
    ],
  )
  const early = await solve(
    'Prioritize finishing time first. Which order should we schedule for these deadlines?',
    note,
  )
  assert.deepEqual([early.options[2].late, early.options[2].elapsed], [1, 28])
  const unknown = await solve(question, note.replace('Switching paper takes three minutes.', ''))
  assert.match(unknown.lead, /Measure/)
  const sensitivity = await solve(
    'Our changeover time varies. When does your advice stop working? From zero through nine whole minutes.',
    note,
  )
  assert.deepEqual(
    sensitivity.results.map((x) => Number(x.grouped)),
    [1, 1, 1, 0, 0, 0, 1, 1, 1, 1],
  )
  assert.match(sensitivity.details, /late/)
  const same = await a.run(
    input(
      'Can we reorder the batch to meet more deadlines?',
      csv.replace('Job,Paper,Minutes,Due', 'Ref,Tone,Runtime,Latest'),
      'Noise',
      note.replace('three minutes', '180 seconds'),
    ),
  )
  assert.equal(same.story.decision.artifact.options[2].late, 0)
  for (const broken of [
    note + ' Switching takes eight minutes.',
    note + ' There are two machines.',
    note + ' This must follow another step.',
  ])
    assert.equal((await solve(question, broken)).type, 'collection protocol')
})
test('one new observation changes the next operation and an independent recomputation', async (t) => {
  const a = store(t)
  const q = 'Is the paired change in brightness robust to a single observation?'
  const records = 'Tag,Before (lx),After (lx)\nx,3,5\ny,7,9\nz,12,'
  const [stable, fragile] = await Promise.all(
    [14, 7].map(async (x) => store(t).run(input(q, records + x))),
  )
  assert.deepEqual(
    stable.record.steps[0].artifact.compiled,
    fragile.record.steps[0].artifact.compiled,
  )
  assert.equal(stable.story.decision.artifact.branch, 'sign check')
  assert.equal(fragile.story.decision.artifact.branch, 'median')
  assert.deepEqual(fragile.story.decision.artifact.weak, ['z'])
  for (const s of [
    records + '?',
    (records + '4').replace('After (lx)', 'After (W)'),
    (records + '4').replace('y,', 'x,'),
  ])
    assert.equal((await a.run(input(q, s))).story.decision.artifact.type, 'collection protocol')
})
test('infer an expression only on development examples and reject a failed confirmation', async (t) => {
  const h = store(t)
  const q = 'Can you recover the formula for Score?'
  const data =
    'Key,A,B,C,Score\na,9,3,1,26\nb,7,2,5,9\nc,3,8,2,22\nd,6,4,7,17\ne,10,2,3,17\nf,5,4,8,'
  const valid = await h.run(input(q, data + '12'))
  const changed = await h.run(input(q, data + '13'))
  const [a, b] = [valid, changed].map((x) => x.record.steps[0].artifact.compiled)
  assert.deepEqual(a, b)
  assert.equal(a.level, 'procedure')
  assert.match(valid.story.title, /survived/)
  assert.match(changed.story.title, /failed/)
  assert.ok(documents(valid)['procedure.json'])
  const tampered = structuredClone(valid)
  tampered.record.steps[0].artifact.compiled.code.expression = ['exec', 'x']
  tampered.sha256 = hash(JSON.stringify(tampered.record))
  assert.throws(() => verify(tampered), /differs/)
  const exceeded = await h.run(input(question, csv + '\nF,X,2,15\nG,X,2,15\nH,Y,1,12', note))
  assert.equal(exceeded.story.decision.artifact.type, 'collection protocol')
})
test('a matching table and new change measurement reopens only the affected decision', async (t) => {
  const h = store(t)
  const parent = await h.run(input(question, csv, note), { mode: 'keep' })
  h.restart()
  await h.run(
    input(
      'How long does changing the material take?',
      csv.replace('B,Y', 'W,Y'),
      note.replace('three', 'eight'),
    ),
  )
  assert.equal(h.q.archive.status(parent.record.id).revision, 1)
  await h.run(
    input('How long does changing the material take?', csv, note.replace('three', 'eight')),
  )
  const d = h.q.archive.status(parent.record.id)
  assert.equal(d.revision, 2, d.reason)
  const next = h.q.get(d.current)
  assert.equal(verify(pack(next)).assembly.version, 'procedure-source/1')
  assert.equal(
    next.steps.at(-1).artifact.result.grouped ??
      next.steps.at(-1).artifact.result.results[0].grouped,
    true,
  )
  assert.deepEqual(pack(h.q.get(parent.record.id)), parent)
})
