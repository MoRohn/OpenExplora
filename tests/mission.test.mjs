import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { queue } from '../engine/queue.mjs'
import { verify, pack, hash } from '../engine/record.mjs'
import { infer, samples } from '../web/plans.js'
import { initial, correction } from '../web/research-fixtures.js'
import { cadence, discrepancy } from '../web/discovery-fixtures.js'
import { documents } from '../web/outputs.js'
import { story } from '../web/exhibit.js'
const src = (text, kind = 'Transcript', locator = 'Interview') => ({
  label: 'Field notes',
  kind,
  locator,
  text,
})
const ask = (question, ...sources) => ({ question, sources })
function archive(t, policy = {}) {
  const home = mkdtempSync(join(tmpdir(), 'mission-'))
  const open = () => queue(home, 'test', false, { pressure: () => '', ...policy })
  let q = open()
  t.after(() => {
    q.close()
    rmSync(home, { recursive: true, force: true })
  })
  async function drain() {
    let n = 0
    while (await q.tick()) assert(++n < 70)
  }
  return {
    get q() {
      return q
    },
    reopen() {
      q.close()
      q = open()
    },
    drain,
    async run(x, options = {}) {
      const plan = { ...infer(x.question, x.sources), ...options }
      const { id } = q.create({ ...x, plan })
      await drain()
      const r = q.get(id)
      assert.equal(r.status, 'complete', r.reason)
      const pkg = pack(r)
      verify(pkg)
      const prior = structuredClone(pkg)
      story(pkg.story, pkg.challenge)
      assert.deepEqual(pkg, prior)
      return r
    },
  }
}
const keep = { mode: 'keep' }
test('prose routes to an independently checked clock with an enforceable minimum gain', async (t) => {
  const h = archive(t)
  const x = ask('A six-minute monitor takes ten readings per minute. Can it detect more events?')
  const r = await h.run(x)
  assert.equal(r.plan.method, 'discovery')
  assert.equal(r.problem.request, x.question)
  const pkg = pack(r)
  assert.equal(pkg.format, 'openexplora/3')
  assert.deepEqual(
    pkg.story.schedules.map((s) => s.worst),
    [10, 10, 50],
  )
  assert.equal(pkg.story.decision.artifact.minuteSlots.flat().length, 60)
  assert.match(documents(pkg)['schedule.csv'], /0 6 12/)
  const stricter = await h.run(x, { gain: 41 })
  assert.deepEqual(pack(stricter).story.decision.artifact.offsets, Array(6).fill(0))
  const other = await h.run(
    ask('Find missed pulses.', src('The sensor takes 7 samples every minute for four minutes.')),
  )
  assert.equal(other.steps[3].artifact.count, 64)
  assert.equal(other.sources[1].text, 'The sensor takes 7 samples every minute for four minutes.')
  assert.throws(() =>
    h.q.create({ ...x, plan: { ...r.plan, schedule: { minutes: 20, reads: 10 } } }),
  )
})
test('binding and optional handling decisions evaluate different feasible sets and reject stale advice', async (t) => {
  const h = archive(t)
  const a = await h.run(ask('Will a three-item limit save boxes?'))
  const b = await h.run(ask('We must respect a 3-item cap per box. How many boxes are needed?'))
  const [x, y] = [a, b].map((r) => r.steps.at(-1).artifact.cost)
  assert.deepEqual([x.total, x.moreBoxes, x.fewerBoxes, x.removedFailures], [5341, 5180, 0, 76])
  assert.equal(x.feasible - x.feasibleExact, 76)
  assert.equal(y.feasible, y.feasibleExact)
  assert.equal(y.rejected, 5295)
  assert.equal(pack(b).story.decision.comparison[2][1], '16,023 boxes')
  assert.match(pack(b).story.turn, /5,290 additional boxes/)
  assert.notEqual(pack(a).story.title, pack(b).story.title)
  const changed = pack(a)
  changed.record.problem.required = true
  changed.sha256 = hash(JSON.stringify(changed.record))
  assert.throws(() => verify(changed), /contract/)
  const study = await h.run(discrepancy)
  assert.equal(study.steps.at(-1).artifact.cost.total, 5341)
})
test('evidence retention and shared-detector challenges affect the advice', async (t) => {
  const h = archive(t)
  const r = await h.run(samples[5])
  assert.deepEqual(
    r.steps.at(-1).artifact.policies.map((x) => [x.tokens, x.retained]),
    [
      [45, 6],
      [28, 5],
      [33, 6],
    ],
  )
  const x = structuredClone(samples[3])
  const before = await h.run(x)
  x.sources[0].text = x.sources[0].text
    .split('\n')
    .map((line, i) => (i ? line.split(',').slice(0, 2).join(',') + ',100' : line))
    .join('\n')
  const after = await h.run(x)
  assert.notEqual(pack(before).story.title, pack(after).story.title)
  assert.deepEqual(before.steps[1].artifact.predictions, after.steps[1].artifact.predictions)
  const timing = await h.run(cadence)
  assert(h.q.archive.connections(timing.id).some((x) => x.anchor === 'sampling'))
  const packing = await h.run(samples[0])
  assert(
    h.q.archive
      .connections(packing.id)
      .some((x) => x.method === 'retrieval' && x.kind === 'analogy'),
  )
})
test('contradictory speech and OCR reconnect after restart, with exact passages and withdrawal', async (t) => {
  const h = archive(t)
  const a = await h.run(
    ask('What did the station release?', src('Station VX73 released 48 ML in 2025.', 'OCR')),
    keep,
  )
  h.reopen()
  for (const text of [
    'Station VX73 released 49 ML in 2024.',
    'Station VX74 released 50 ML in 2025.',
    'Station VX73 released 48 ML in 2025.',
    'Station VX73 released 48 mL in 2025.',
  ]) {
    await h.run(ask('Does this pass?', src(text)))
    assert.equal(h.q.archive.status(a.id).revision, 1)
  }
  const b = await h.run(
    ask('What did the witness recall?', src('Station VX73 released 20 ML in 2025.')),
  )
  const current = h.q.get(h.q.archive.status(a.id).current)
  assert.equal(current.lineage.report.kind, 'conflict')
  assert.equal(verify(pack(current)).assembly.inputs, 2)
  assert.equal(h.q.archive.checkRefs(current), 2)
  assert.equal(h.q.archive.status(b.id), null)
  await h.run(ask('What did the witness recall?', b.sources[0]))
  assert.equal(h.q.archive.status(a.id).revision, 2)
  const bad = structuredClone(current)
  bad.lineage.report.reason = 'Proof'
  assert.throws(() => verify(pack(bad)), /Connection/)
  h.q.archive.rebuild()
  await h.drain()
  assert.equal(h.q.archive.status(a.id).current, current.id)
  h.q.remove(b.id, true)
  assert.equal(h.q.get(current.id), null)
  assert(!h.q.archive.connections(a.id).some((x) => x.id === b.id))
})
test('unscoped row identities enable a join, generic IDs and incompatible populations abstain', async (t) => {
  const h = archive(t)
  const ids = ['AX1001', 'AX1002', 'BX1001', 'BX1002']
  const first = src(
    'Parcel,Route,Hours\n' + ids.map((id, i) => [id, id[0], i + 4].join(',')).join('\n'),
    'Table',
    'Depot X41',
  )
  const a = await h.run(ask('Do arrival times differ?', first), keep)
  const data = 'Parcel,Weather\nBX1001,Dry\nAX1001,Dry\nAX1002,Wet\nBX1002,Wet'
  await h.run(ask('Different depot', src(data, 'Table', 'Depot X42')))
  assert.equal(h.q.archive.status(a.id).revision, 1)
  await h.run(ask('Weather', src(data, 'Table', 'Depot X41')))
  const r = h.q.get(h.q.archive.status(a.id).current)
  assert.equal(r.plan.method, 'matched')
  assert.equal(r.lineage.report.kind, 'join')
  assert.deepEqual(
    r.steps.at(-1).artifact.matched.map((x) => x.delta),
    [-2, -2],
  )
  assert.equal(verify(pack(r)).assembly.version, 'connection/1')
})
test('a cross-domain reversal triggers a new test only with transfer enabled', async (t) => {
  for (const transfer of [true, false]) {
    const h = archive(t, { transfer })
    const x = await h.run(
      ask(
        'Do pellets lose mass?',
        src(
          'Tray,Material,Grams,Humidity\nA1,A,15,Wet\nA2,A,16,Wet\nA3,A,2,Dry\nB1,B,18,Wet\nB2,B,3,Dry\nB3,B,4,Dry',
          'Table',
        ),
      ),
      keep,
    )
    await h.run(samples[6])
    const d = h.q.archive.status(x.id)
    assert.equal(d.revision, transfer ? 2 : 1)
    if (transfer) {
      const r = h.q.get(d.current)
      assert.equal(r.lineage.report.kind, 'method')
      assert.equal(r.sources.length, 1)
      assert.equal(r.steps.at(-1).artifact.reversed, true)
    }
  }
})
test('a stray identifier never revises a register', async (t) => {
  const h = archive(t)
  const r = await h.run(initial, keep)
  await h.run(ask('What equipment was stored?', src('An E72 case was found in the storeroom.')))
  assert.equal(h.q.archive.status(r.id).revision, 1)
  await h.run(ask('Which coverage notice arrived?', correction))
  assert.equal(h.q.archive.status(r.id).revision, 2)
})
test('an unanswered question wakes on a matching row in another method', async (t) => {
  const h = archive(t)
  const r = await h.run(ask('What was the measured output from sensor PX723?'), keep)
  await h.run(
    ask(
      'Compare sites',
      src(
        'Sensor,Site,Output (kWh)\nPX723,East,43\nZX361,West,25\nQT663,West,44\nRF143,East,28',
        'Table',
      ),
    ),
  )
  const current = h.q.get(h.q.archive.status(r.id).current)
  assert.equal(current.lineage.report.kind, 'observation')
  assert.equal(current.lineage.report.right, 'PX723,East,43')
  assert.equal(verify(pack(current)).assembly.inputs, 1)
})
