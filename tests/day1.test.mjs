import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import child from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { queue } from '../engine/queue.mjs'
import { pack, verify } from '../engine/record.mjs'
import { routePlan, withDirection } from '../web/guide.js'
import { coverageNotice, featuredStudies, studyInputs } from '../web/featured-studies.js'
import { documents } from '../web/outputs.js'

function input(mode = 'focused', index = 1) {
  const { question, sources } = studyInputs(featuredStudies[index])
  const plan = withDirection(routePlan(question, sources), mode, true)
  return { question, sources, plan, consent: true, ticket: randomUUID() }
}
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'oe-day1-'))
  let q,
    now = Date.now()
  const events = []
  const open = (exclusiveWriter = true) => {
    q?.close()
    return (q = queue(dir, 'test', true, {
      exclusiveWriter,
      clock: () => now,
      pressure: () => '',
      notify: (...args) => events.push(args),
    }))
  }
  open()
  const db = new DatabaseSync(join(dir, 'archive.sqlite'))
  t.after(() => {
    db.close()
    q.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return {
    q,
    db,
    open,
    events,
    advance: (ms) => {
      now += ms
    },
  }
}
async function drain(q) {
  for (let n = 0; n < 12; n++) if (!(await q.tick())) return
  assert.fail('Retry bound exceeded')
}
function interruptWorkers(t, positions) {
  const original = child.spawn
  let n = 0
  const mock = t.mock.method(child, 'spawn', (...args) => {
    const proc = original(...args)
    if (args[1].includes('engine/worker.mjs') && positions.includes(++n)) proc.kill('SIGKILL')
    return proc
  })
  syncBuiltinESMExports()
  t.after(() => {
    mock.mock.restore()
    syncBuiltinESMExports()
  })
}
for (const mode of ['focused', 'deep']) {
  for (const step of [0, 1, 2])
    test(
      mode + ' recovers step ' + step + ' once with no duplicate publication or usage',
      async (t) => {
        const h = fixture(t),
          d = input(mode),
          id = h.q.create(d, 'owner').id
        for (let j = 0; j < step; j++) await h.q.tick()
        const now = Date.parse(h.q.get(id).created)
        h.db
          .prepare("INSERT INTO attempts VALUES ('orphan',?,?,?,?,0,'active')")
          .run(id, step, now, now + 30000)
        h.advance(250)
        const observer = h.open(false)
        assert.ok(!(await observer.tick()))
        const q = h.open()
        assert.equal(q.create(d, 'owner').id, id)
        assert.equal(q.receipt('owner').run, id)
        await drain(q)
        assert.equal(q.get(id).status, 'complete')
        assert.equal(verify(pack(q.get(id))).verified, 3)
        assert.equal(q.list().length, 1)
        assert.equal(h.db.prepare("SELECT ms FROM attempts WHERE id='orphan'").get().ms, 250)
        assert.equal(
          h.db.prepare("SELECT count(*) n FROM attempts WHERE outcome='active'").get().n,
          0,
        )
        assert.equal(
          h.db.prepare('SELECT sum(ms) n FROM attempts').get().n,
          h.db.prepare('SELECT sum(ms) n FROM usage').get().n,
        )
        assert.throws(() => q.create(input(mode), 'owner'), /used/)
      },
    )
  for (const position of [1, 2, 4])
    test(
      mode + ' retries a killed worker at subprocess ' + position + ' including verification',
      async (t) => {
        const h = fixture(t),
          d = input(mode),
          id = h.q.create(d, 'owner').id
        interruptWorkers(t, [position])
        await drain(h.q)
        assert.equal(h.q.get(id).status, 'complete')
        assert.deepEqual(h.events, [['retry', id]])
        assert.equal(h.q.create(d, 'owner').id, id)
        assert.equal(h.q.get(id).steps.length, 3)
        assert.equal(
          h.db.prepare("SELECT count(*) n FROM attempts WHERE outcome='failed'").get().n,
          1,
        )
        assert.equal(verify(pack(h.q.get(id))).verified, 3)
      },
    )
}
test('repeated worker loss is bounded, report is idempotent and withdrawal does not grant a second run', async (t) => {
  const h = fixture(t),
    d = input(),
    id = h.q.create(d, 'one').id
  interruptWorkers(t, [1, 2, 3])
  await drain(h.q)
  assert.equal(h.q.get(id).status, 'failed')
  assert.deepEqual(h.events, [
    ['retry', id],
    ['failed', id],
  ])
  assert.equal(h.q.report(id), true)
  assert.equal(h.q.report(id), false)
  assert.equal(h.q.owns(id, 'two'), false)
  assert.equal(h.q.create(d, 'one').id, id)
  h.q.remove(id)
  assert.throws(() => h.q.create(d, 'one'), /used/)
  assert.deepEqual(h.q.receipt('one'), { withdrawn: true })
  h.advance(86400000)
  h.q.expire()
  assert.throws(() => h.q.create(d, 'one'), /used/)
  assert.ok(h.q.create(d, 'new session').id !== id)
})
test('an expired lease is accounted for even when the public deadline is missed', async (t) => {
  const h = fixture(t),
    x = h.q.create(input(), 'one')
  const now = Date.parse(x.created)
  h.db
    .prepare("INSERT INTO attempts VALUES ('lost',?,0,?,?,0,'active')")
    .run(x.id, now, now + 30000)
  h.advance(31000)
  const q = h.open()
  await drain(q)
  assert.equal(q.get(x.id).status, 'stopped')
  assert.equal(h.db.prepare("SELECT ms FROM attempts WHERE id='lost'").get().ms, 10000)
  assert.equal(h.db.prepare("SELECT count(*) n FROM attempts WHERE outcome='active'").get().n, 0)
})
test('public limits recover on the clock boundary without deleting or extending receipts', (t) => {
  const h = fixture(t)
  for (let i = 0; i < 12; i++) {
    const x = h.q.create(input(), String(i))
    h.q.control(x.id, 'stop', String(i))
  }
  h.advance(59999)
  assert.throws(() => h.q.create(input(), '13'), /busy/)
  h.advance(1)
  assert.ok(h.q.create(input(), '13').id)
  const insert = h.db.prepare('insert into receipts(owner,run,created) values (?,?,?)')
  for (let i = 0; i < 987; i++) insert.run('other' + i, randomUUID(), Date.now() - 120000)
  assert.throws(() => h.q.create(input(), '14'), /busy/)
  h.advance(86400000)
  h.q.expire()
  assert.ok(h.q.create(input(), '14').id)
})
test('Deep dive computes extra checked omissions and preserves the previous plan format', async (t) => {
  const { q } = fixture(t)
  for (const index of [1, 2]) {
    const quick = input('focused', index),
      deep = input('deep', index),
      old = input('deep', index)
    delete old.plan.recheck
    const [a, b, c] = [quick, deep, old].map((x, i) => q.create(x, index + '-' + i).id)
    await drain(q)
    const packages = [a, b, c].map((id) => pack(q.get(id)))
    for (const p of packages) verify(p)
    const [baseline, extra, legacy] = packages
    assert.deepEqual(baseline.challenge, legacy.challenge)
    assert.notDeepEqual(extra.challenge, baseline.challenge)
    if (index === 1) {
      assert.match(extra.challenge.summary, /7 of 28/)
      assert.deepEqual(
        extra.challenge.rows.map((x) => x.value),
        [2, -74 / 6, 43 / 6],
      )
    } else assert.equal(extra.challenge.rows.length, baseline.challenge.rows.length + 3)
    assert.match(documents(extra)['sensitivity.csv'], index === 1 ? /Lowest mean/ : /Omit 5 m/)
    extra.challenge.rows.at(-1).value++
    assert.throws(() => verify(extra), /Sensitivity/)
  }
})
test('only known example identities signal missing keys and tolerate reordering', () => {
  for (const ex of featuredStudies)
    for (const s of [ex.sources[0], ex.more]) {
      const [head, ...rows] = s.text.split('\n')
      assert.equal(coverageNotice({ ...s, text: [head, ...rows.reverse()].join('\n') }), '')
      const key = rows.pop().split(',')[0]
      const missing = { ...s, text: [head, ...rows].join('\n') }
      assert.ok(coverageNotice(missing).includes(key))
      assert.equal(coverageNotice({ ...missing, label: 'Separate data' }), '')
      assert.equal(coverageNotice(s), '')
    }
})
