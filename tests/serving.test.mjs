import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { queue } from '../engine/queue.mjs'
import { pack, verify } from '../engine/record.mjs'
import { canary, transition } from '../engine/serving.mjs'
import { dispatch, incidents, signals, burn } from '../ops/monitor.mjs'
import { routePlan, withDirection } from '../web/guide.js'
import { studyInputs, featuredStudies } from '../web/featured-studies.js'
import { evaluate } from '../evals/operations/quality.mjs'

function sample(i) {
  const d = studyInputs(featuredStudies[i])
  return {
    ...d,
    plan: withDirection(routePlan(d.question, d.sources), i ? 'deep' : 'focused', true),
    ticket: randomUUID(),
    consent: true,
  }
}
function fixture(t, opts = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'oe-public-lanes-'))
  const q = queue(dir, 'trial', true, { pressure: () => '', reuse: true, workers: 2, ...opts })
  const db = new DatabaseSync(join(dir, 'archive.sqlite'))
  t.after(() => {
    q.close()
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return { q, dir, db }
}
test('concurrent public claims stay distinct, preserve ownership and verify exactly once', async (t) => {
  const { q, db } = fixture(t)
  const items = [sample(0), sample(1)]
  const runs = items.map((d, i) => q.create(d, 'owner' + i))
  const a = q.tick(),
    b = q.tick()
  assert.equal(q.stats().busy, 2)
  assert.equal(
    db.prepare("SELECT count(distinct run) n FROM attempts WHERE outcome='active'").get().n,
    2,
  )
  assert.equal(await q.tick(), undefined)
  await Promise.all([a, b])
  for (let i = 0; i < 10 && q.stats().queued; i++) await Promise.all([q.tick(), q.tick()])
  assert.ok(q.stats().hits >= 2)
  for (const [index, { id }] of runs.entries()) {
    const record = q.get(id)
    assert.equal(record.status, 'complete')
    assert.ok(verify(pack(record)).verified)
    assert.equal(record.question, items[index].question)
    assert.equal(q.create(items[index], 'owner' + index).id, id)
    assert.equal(
      db.prepare("select count(*) n from attempts where run=? and outcome='committed'").get(id).n,
      record.steps.length,
    )
  }
  assert.equal(
    db.prepare('select sum(ms) n from attempts').get().n,
    db.prepare('select sum(ms) n from usage').get().n,
  )
})
test('paused intake preserves the receipt and cancellation revokes an in-flight worker', async (t) => {
  let paused = false
  const { q, db } = fixture(t, { paused: () => paused })
  const d = sample(0),
    id = q.create(d, 'a').id
  const work = q.tick()
  paused = true
  assert.equal(q.create(d, 'a').id, id)
  assert.throws(() => q.create(sample(1), 'b'), /busy/)
  assert.equal(q.receipt('b'), undefined)
  q.control(id, 'stop', 'a')
  await work
  assert.equal(q.get(id).status, 'stopped')
  assert.equal(q.get(id).steps.length, 0)
  assert.equal(
    db.prepare("select count(*) n from attempts where outcome in ('active','committed')").get().n,
    0,
  )
  paused = false
  assert.ok(q.create(sample(2), 'b').id)
})
test('expiry invalidates a running attempt even when no other worker claimed it', async (t) => {
  let now = Date.now()
  const { q, db } = fixture(t, { clock: () => now })
  const id = q.create(sample(1), 'one').id
  const tick = q.tick()
  now += 31000
  await tick
  assert.equal(q.get(id).steps.length, 0)
  assert.equal(db.prepare('select outcome from attempts').get().outcome, 'expired')
})
test('probe verifies a fresh result outside all visitor namespaces', async (t) => {
  const { q, dir } = fixture(t)
  await canary(dir, 'fixture')
  assert.equal(q.list().length, 0)
  assert.equal(readdirSync(dir).filter((x) => x.startsWith('.probe-')).length, 0)
})
test('critical storage, sustained pressure, hysteresis, degradation and recovery', () => {
  const ok = { free: 2e9, inodes: 20000, memory: 0.4, lag: 10, oldestMs: 0 }
  let s = { state: 'healthy', stable: 5, pressure: 0 }
  const sample = (x) => (s = transition(s, { ...ok, ...x })).state
  assert.equal(sample({ memory: 0.8 }), 'healthy')
  assert.equal(sample({ memory: 0.8 }), 'pressure')
  assert.equal(sample({ memory: 0.95 }), 'paused')
  assert.equal(sample({ storage: false }), 'unavailable')
  assert.equal(sample({ failures: 2 }), 'degraded')
  assert.equal(sample({}), 'degraded')
  assert.equal(sample({}), 'recovering')
  sample({})
  sample({})
  assert.equal(sample({}), 'healthy')
  assert.equal(sample({ inodes: 12 }), 'paused')
})
test('monitor handles sustained failure, fallback, silence, acknowledgement, escalation and resolution', async () => {
  const state = {},
    received = [],
    cfg = {
      environment: 'test',
      current: 'a',
      previous: 'b',
      evidence: 'status',
      runbook: 'incident',
    }
  const tick = (now, bad, extra = {}) =>
    dispatch(state, incidents(state, bad, now, extra), now, cfg, async (route, msg) => {
      if (route === 'page') return false
      received.push(msg)
      return true
    })
  await tick(0, ['outage'])
  await tick(60000, ['outage'], { silenceUntil: 70000 })
  assert.equal(received.length, 0)
  assert.deepEqual(
    (await tick(75000, ['outage'])).map((x) => x.ok),
    [false, true],
  )
  await tick(80000, ['outage'])
  await tick(380000, ['outage'])
  await tick(390000, [])
  await tick(421000, [])
  assert.deepEqual(
    received.map((x) => x.kind),
    ['open', 'escalate', 'resolved'],
  )
  await tick(450000, ['queue'])
  await tick(490000, ['queue'])
  state.queue.ack = 500000
  assert.equal((await tick(900000, ['queue'])).length, 0)
  assert.deepEqual(signals({ monitored: true, canaryAgeMs: 1, monitorAge: 121000 }), ['monitor'])
  assert.ok(burn([{ t: 123, total: 150, bad: 5 }], 130))
  assert.ok(!burn([{ t: 123, total: 3, bad: 1 }], 130))
})
test('source review reproduces late amendments and abstains on clipped evidence', () =>
  assert.equal(evaluate().scores.coverage, 12))
