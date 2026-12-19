import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { queue } from '../engine/queue.mjs'
import { verify, pack, hash } from '../engine/record.mjs'
import { infer, samples } from '../web/plans.js'
import { stages } from '../web/continuous-fixtures.js'
import { initial, correction } from '../web/research-fixtures.js'
const [first, second, third] = stages
function harness(t, settings = {}) {
  const path = mkdtempSync(join(tmpdir(), 'continuous-'))
  let clock = Date.now()
  const policy = { clock: () => clock, pressure: () => '', ...settings }
  let q = queue(path, 'test', false, policy)
  const db = new DatabaseSync(join(path, 'archive.sqlite'))
  t.after(() => {
    db.close()
    q.close()
    rmSync(path, { recursive: true, force: true })
  })
  return {
    get q() {
      return q
    },
    db,
    advance(ms) {
      clock += ms
    },
    restart() {
      q.close()
      q = queue(path, 'test', false, policy)
    },
    async drain() {
      let count = 0
      while (await q.tick()) if (++count > 50) throw Error('Wake loop')
    },
    add(x, mode = 'once') {
      return q.create({ ...x, plan: { ...infer(x.question, x.sources), mode } }).id
    },
  }
}
function change(x, replace) {
  const o = structuredClone(x)
  replace(o.sources[0])
  return o
}
test('a standing comparison survives restart, withdrawal, stale delivery and independent replay', async (t) => {
  const h = harness(t)
  h.add(samples[4])
  h.add(samples[6])
  await h.drain()
  const root = h.add(first, 'keep')
  await h.drain()
  assert.equal(h.q.get(root).assembly.methods.length, 2)
  const before = pack(h.q.get(root))
  assert.equal(before.record.assembly.delta, 1)
  const condition = h.add(second)
  for (let j = 0; j < 8 && h.q.archive.status(root).state !== 'running'; j++) await h.q.tick()
  assert.equal(h.q.archive.status(root).state, 'running')
  h.restart()
  await h.drain()
  const middle = h.q.get(h.q.archive.status(root).current)
  assert.deepEqual(
    middle.steps.at(-1).artifact.matched.map((x) => x.delta),
    [-2, -2],
  )
  const correction = h.add(third)
  await h.drain()
  h.add(third)
  h.add(second)
  await h.drain()
  const state = h.q.archive.status(root)
  assert.equal(state.revision, 3)
  const r = h.q.get(state.current)
  assert.deepEqual(
    r.steps.at(-1).artifact.matched.map((x) => x.delta),
    [1, -2],
  )
  assert.equal(r.assembly.delta, 1.75)
  assert.equal(h.q.archive.checkRefs(r), 5)
  for (const row of state.history) assert.equal(verify(pack(h.q.get(row.id))).assembly.rows, 8)
  assert.deepEqual(pack(h.q.get(root)), before)
  const copy = pack(structuredClone(r))
  copy.record.assembly.rows[0].condition[1]++
  copy.sha256 = hash(JSON.stringify(copy.record))
  assert.throws(() => verify(copy), /Assembly/)
  const one = h.add(first)
  await h.drain()
  assert.equal(h.q.archive.status(one), null)
  assert.equal(h.q.get(one).assembly.delta, 1.75)
  const attempts = h.db.prepare('select count(*) n from attempts').get().n
  h.advance(86400000)
  await h.drain()
  assert.equal(h.db.prepare('select count(*) n from attempts').get().n, attempts)
  h.q.remove(correction, true)
  assert.throws(() => h.add(third), /withdrawn/)
  assert.equal(h.q.get(r.id), null)
  assert.equal(h.q.get(one), null)
  assert.ok(h.q.get(middle.id))
  assert.equal(h.q.archive.status(root).current, null)
  h.q.remove(condition, true)
  assert.equal(h.q.get(middle.id), null)
})
test('identical identifiers from incompatible scopes and invalid joins stay out', async (t) => {
  for (const fake of [
    (s) => (s.locator = s.locator.replace('Minutes', 'Seconds')),
    (s) => (s.locator = s.locator.replace('Work orders', 'Payroll')),
    (s) => (s.locator = s.locator.replace('Shift 42', 'Shift 43')),
    (s) => (s.text = s.text.replace('B3', 'Z8')),
    (s) => (s.text = s.text.replace('B3', 'A2')),
    (s) => (s.text = s.text.replace('B3,Light', 'B3,')),
  ]) {
    const h = harness(t)
    const root = h.add(first, 'keep')
    await h.drain()
    h.add(change(second, fake))
    await h.drain()
    assert.equal(h.q.archive.status(root).revision, 1)
    assert.equal(h.q.archive.status(root).current, root)
  }
})
test('different labels, units and row order preserve group orientation', async (t) => {
  const h = harness(t)
  const transform = (x) =>
    change(x, (s) => {
      s.locator = s.locator.replace('Minutes', 'Distance (km)').replace('North mill', 'Depot 2')
      const [header, ...rows] = s.text
        .replace('Minutes', 'Distance (km)')
        .replaceAll('Job', 'Parcel')
        .replaceAll('Heavy', 'Far')
        .replaceAll('Light', 'Near')
        .split('\n')
      s.text = [header, ...rows.reverse()].join('\n')
    })
  h.add(transform(second))
  await h.drain()
  const id = h.add(transform(first))
  await h.drain()
  const r = h.q.get(id)
  assert.equal(r.plan.method, 'matched')
  assert.equal(r.assembly.delta, 1)
  assert.equal(r.steps.at(-1).artifact.reversed, true)
})
test('pause in flight, restart, stale input and stop guard the commit', async (t) => {
  const h = harness(t)
  const id = h.add(first, 'keep')
  const work = h.q.tick()
  h.q.directiveControl(id, 'pause')
  await work
  assert.equal(h.q.get(id).steps.length, 0)
  h.restart()
  assert.equal(h.q.archive.status(id).state, 'paused')
  h.q.directiveControl(id, 'resume')
  await h.drain()
  h.add(second)
  for (let j = 0; j < 8 && h.q.archive.status(id).state !== 'running'; j++) await h.q.tick()
  const stale = h.q.tick()
  h.add(third)
  await stale
  await h.drain()
  assert.equal(h.q.archive.status(id).revision, 2)
  assert.equal(h.q.get(h.q.archive.status(id).current).assembly.delta, 1.75)
  assert.equal(h.db.prepare("SELECT count(*) n FROM attempts WHERE outcome='stale'").get().n, 1)
  h.q.directiveControl(id, 'stop')
  h.restart()
  h.add(change(third, (s) => (s.locator = s.locator.slice(0, -1) + '3')))
  await h.drain()
  assert.equal(h.q.archive.status(id).state, 'stopped')
  assert.equal(h.db.prepare("SELECT count(*) n FROM attempts WHERE outcome='active'").get().n, 0)
})
test('legacy coverage rebuild verifies before indexing and quarantines damaged history', async (t) => {
  const h = harness(t)
  const a = h.add(samples[4]),
    b = h.add(samples[6])
  await h.drain()
  h.q.archive.rebuild()
  h.db
    .prepare("update runs set record=json_set(record,'$.steps[0].observation','broken') where id=?")
    .run(b)
  h.restart()
  await h.drain()
  assert.deepEqual(h.q.archive.summary().coverage, {
    total: 2,
    indexed: 1,
    failed: 1,
    excluded: 0,
    pending: 0,
  })
  const root = h.add(first, 'keep')
  await h.drain()
  assert.deepEqual(
    h.q.get(root).assembly.methods.map((x) => x.run),
    [a],
  )
})
test('deep research can reopen on an independent versioned coverage correction', async (t) => {
  const h = harness(t)
  const root = h.add(initial, 'keep')
  await h.drain()
  h.add({ question: 'Which logger notice arrived?', sources: [correction] })
  await h.drain()
  const d = h.q.archive.status(root)
  assert.equal(d.revision, 2)
  const pkg = pack(h.q.get(d.current))
  assert.ok(verify(pkg).assembly.verified)
  assert.equal(pkg.story.analysis.current.percent, -4)
})
test('controlled clock preserves idle progress across resource loss and a full UTC budget', async (t) => {
  let busy = false
  const h = harness(t, { pressure: (mode) => (mode === 'idle' && busy ? 'User active' : '') })
  const id = h.add(first, 'idle')
  const pending = h.q.tick()
  busy = true
  await pending
  assert.equal(h.q.get(id).status, 'waiting')
  assert.equal(h.q.get(id).steps.length, 0)
  busy = false
  h.q.charge(h.q.remaining())
  h.advance(16000)
  await h.drain()
  assert.equal(h.q.get(id).reason, 'Daily limit reached')
  h.restart()
  h.advance(86400000)
  await h.drain()
  assert.equal(h.q.get(id).status, 'complete')
  const count = () => h.db.prepare('select count(*) n from attempts').get().n
  const initial = count()
  for (let i = 0; i < 24; i++) {
    h.advance(3600001)
    await h.drain()
  }
  assert.equal(count(), initial)
  assert.equal(h.q.archive.status(id).revision, 1)
})
test('an expired claim is charged once and only one retry can commit', async (t) => {
  const h = harness(t)
  const id = h.add(first, 'keep')
  const at = Date.now()
  h.db
    .prepare("insert into attempts values('abandoned',?,0,?,?,0,'active')")
    .run(id, at, at + 30000)
  h.restart()
  await h.drain()
  assert.equal(h.q.get(id).steps.length, 0)
  h.advance(31000)
  await h.drain()
  h.restart()
  await h.drain()
  const attempts = h.db
    .prepare('select * from attempts where run=? and step=0 order by rowid')
    .all(id)
  assert.equal(attempts.length, 2)
  assert.match(attempts[0].outcome, /interrupted/)
  assert.equal(attempts[0].ms, 10000)
  assert.equal(attempts[1].outcome, 'committed')
  assert.equal(h.q.archive.status(id).revision, 1)
})
test('rebuild leaves new work alone and quarantines missing fields', async (t) => {
  const h = harness(t)
  h.db.prepare("insert into runs values('damaged','{}','',0)").run()
  const id = h.add(first)
  await h.q.backfill()
  assert.equal(h.q.archive.summary().coverage.failed, 1)
  assert.equal(h.q.get(id).steps.length, 0)
  assert.equal(await h.q.backfill(), false)
})
test('an imported copy cannot outlive a source withdrawal', async (t) => {
  const h = harness(t)
  const id = h.add(first, 'keep')
  await h.drain()
  const condition = h.add(second)
  await h.drain()
  const r = h.q.get(h.q.archive.status(id).current)
  const copy = h.q.create({ ...r, parent: r.id }, '', null, r)
  assert(verify(pack(copy)).assembly.verified)
  const altered = structuredClone(r)
  altered.series.number = 6
  assert.throws(() => verify(pack(altered)), /revision chain/)
  h.q.remove(condition, true)
  assert.equal(h.q.get(copy.id), null)
  assert.throws(() => h.q.create(r, '', null, r), /withdrawn/)
})
test('a late worker cannot commit after lease expiration', async (t) => {
  const h = harness(t)
  const root = h.add(first, 'keep')
  const pending = h.q.tick()
  h.advance(31000)
  await pending
  assert.equal(h.q.get(root).steps.length, 0)
  assert.equal(h.db.prepare("select count(*) n from attempts where outcome='expired'").get().n, 1)
  await h.drain()
  assert.equal(h.q.archive.status(root).revision, 1)
})
test('a revised change summary is checked offline and withdrawal preserves method origins', async (t) => {
  const h = harness(t)
  const method = h.add(samples[4])
  await h.drain()
  const root = h.add(first, 'keep')
  await h.drain()
  const source = h.add(second)
  await h.drain()
  const current = h.q.get(h.q.archive.status(root).current)
  current.series.reason = 'unsupported change'
  assert.throws(() => verify(pack(current)), /Assembly/)
  h.q.remove(root, true)
  assert.ok(h.q.get(source))
  assert.ok(h.q.get(method))
  assert.equal(h.q.get(current.id), null)
})
