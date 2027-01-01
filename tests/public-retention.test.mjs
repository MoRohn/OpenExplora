import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { queue } from '../engine/queue.mjs'
import { hash, pack, verify } from '../engine/record.mjs'
import { routePlan, withDirection } from '../web/guide.js'
import { studyInputs, featuredStudies } from '../web/featured-studies.js'
import { restore, snapshot } from '../ops/archive.mjs'
const day = 86400000
function input(i = 1) {
  const data = studyInputs(featuredStudies[i])
  return {
    ...data,
    plan: withDirection(routePlan(data.question, data.sources), 'deep', true),
    consent: true,
    ticket: crypto.randomUUID(),
  }
}
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'oe-retain-')),
    dir = join(root, 'public')
  const db = new DatabaseSync(join(root, 'archive.sqlite'))
  let now = Date.now(),
    q
  const open = () => {
    q?.close()
    return (q = queue(root, 'trial', true, { clock: () => now, pressure: () => '' }))
  }
  t.after(() => {
    q?.close()
    db.close()
    rmSync(root, { force: true, recursive: true })
  })
  return {
    db,
    root,
    dir,
    open,
    advance(ms) {
      now += ms
    },
    permit(owner, items) {
      writeFileSync(
        join(root, 'collection.json'),
        JSON.stringify({
          owner,
          expires: now + 3600000,
          questions: items.map((d) => hash(d.question)),
        }),
      )
    },
  }
}
test('cleanup retires receipts independently of evidence, reporting and retry identity', async (t) => {
  const h = fixture(t),
    q = h.open(),
    d = input(),
    r = q.create(d, 'reader')
  while (await q.tick()) {}
  h.advance(day + 1)
  q.expire()
  assert.ok(q.get(r.id))
  assert.equal(q.create(d, 'reader').id, r.id)
  assert.throws(() => q.create(input(), 'reader'), /used/)
  assert.ok(q.report(r.id))
  assert.equal(h.open().report(r.id), false)
})
test('over a thousand sessions survive admission recycling and page beyond 100', (t) => {
  const h = fixture(t),
    d = input()
  let q = h.open(),
    oldest
  for (let i = 0; i < 1005; i++) {
    const owner = 'session' + i
    const r = q.create({ ...d, ticket: crypto.randomUUID() }, owner)
    oldest ??= r.id
    q.control(r.id, 'stop', owner)
    h.advance(100000)
    q.expire()
  }
  q = h.open()
  assert.ok(h.db.prepare('select count(*) n from receipts').get().n < 1000)
  assert.equal(q.page(d.question, 904).more, true)
  assert.equal(q.page(d.question, 905).more, false)
  assert.equal(q.page(d.question, 905).items.length, 100)
  const found = new Set()
  for (let i = 0; i < 1100; i += 100) for (const row of q.list(d.question, i)) found.add(row.id)
  assert.equal(found.size, 1005)
  assert.ok(found.has(oldest))
  assert.ok(q.create(input(), 'newcomer').id)
})
test('legacy publication, ordinary and operator entries survive restart, rebuild and restore', async (t) => {
  const h = fixture(t),
    { db, root } = h
  let q = h.open()
  const first = input(),
    r = q.create(first, 'old')
  while (await q.tick()) {}
  const before = q.get(r.id)
  // Model a v1 archive with the old receipt shape, no durable publication metadata.
  db.exec(`DROP TABLE publications; DROP TABLE receipts; DELETE FROM library;
 CREATE TABLE receipts(owner TEXT PRIMARY KEY,run TEXT UNIQUE,ticket TEXT,fingerprint TEXT,created INTEGER,reports INTEGER DEFAULT 0);
 INSERT INTO receipts(owner,run,created,reports) SELECT owner,id,updated,1 FROM runs;
 PRAGMA user_version=1;`)
  q = h.open()
  assert.equal(q.report(r.id), false)
  const a = input(2),
    b = input(1),
    c = input(2)
  const regular = q.create(a, 'regular')
  const operator = hash('operator')
  h.permit(operator, [b, c])
  const curated = q.create(b, operator)
  assert.equal(q.create(b, operator).id, curated.id)
  assert.throws(() => q.create({ ...c, collection: true }, 'regular'), /used/)
  assert.throws(() => q.create(input(), operator), /used/)
  const extra = q.create(c, operator)
  while (await q.tick()) {}
  assert.deepEqual(q.get(r.id), before)
  const originals = [before, q.get(regular.id), q.get(curated.id)]
  const privateDir = join(root, 'local')
  const local = queue((await import('node:fs')).mkdirSync(privateDir, { recursive: true }), 'test')
  const draft = local.create({ ...input(), question: 'A private draft canary' })
  local.close()
  for (const delta of [day + 1, 30 * day, ...Array(5).fill(70 * day)]) {
    for (const item of [...originals, extra]) assert.ok(q.activity(item.id))
    h.advance(delta)
    q.expire()
    q = h.open()
    q.expire()
    db.exec('DELETE FROM library')
    q.rebuildPublic()
    assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n, 0)
    assert.equal(q.get(draft.id), null)
    assert.deepEqual(q.list('private draft canary'), [])
    for (const record of originals) {
      assert.deepEqual(q.get(record.id), record)
      assert.ok(verify(pack(record)).verified)
      for (const phrase of [record.question, record.steps[0].observation.slice(0, 52)])
        assert.ok(
          q.list(phrase).some((row) => row.id === record.id),
          phrase,
        )
      for (const source of record.sources)
        assert.equal(readFileSync(join(root, source.sha256), 'utf8'), source.text)
    }
    assert.equal(q.create(a, 'regular').id, regular.id)
    assert.throws(() => q.create({ ...a, ticket: crypto.randomUUID() }, 'regular'), /used/)
  }
  assert.ok(q.report(regular.id))
  assert.ok(q.owns(regular.id, 'regular'))
  assert.ok(!q.owns(regular.id, operator))
  q.remove(regular.id)
  q.remove(extra.id)
  q = h.open()
  q.rebuildPublic()
  const saved = join(root, 'backup')
  const meta = await snapshot(root, saved, 'test')
  assert.equal(meta.schema, 3)
  const result = restore(saved, h.dir)
  assert.equal(result.verified, 2)
  const recovered = queue(h.dir, 'test', true)
  try {
    for (const id of [regular.id, extra.id]) {
      assert.equal(recovered.get(id), null)
      assert.ok(!recovered.list().some((row) => row.id === id))
    }
    assert.throws(() => recovered.create(a, 'regular'), /used/)
    assert.deepEqual(recovered.get(r.id), before)
    assert.equal(recovered.report(r.id), false)
  } finally {
    recovered.close()
  }
})
test('90 idle days recycle ordinary and curated work, without deleting shared evidence', async (t) => {
  const h = fixture(t),
    a = input(),
    b = input(),
    operator = hash('editor')
  let q = h.open()
  h.permit(operator, [b])
  const old = q.create(a, 'ordinary'),
    kept = q.create(b, operator)
  while (await q.tick()) {}
  const path = join(h.root, q.get(old.id).sources[0].sha256)
  h.advance(90 * day - 1)
  q.expire()
  assert.equal(q.list(a.question).length, 2)
  assert.ok(q.get(old.id))
  q.rebuildPublic()
  assert.equal(q.activity(kept.id), true)
  h.advance(1)
  q = h.open()
  assert.equal(q.activity(old.id), false)
  assert.equal(q.get(old.id), null)
  assert.deepEqual(
    q.list(a.question).map((v) => v.id),
    [kept.id],
  )
  q.expire()
  assert.equal(q.get(old.id), null)
  assert.deepEqual(
    q.list(a.question).map((v) => v.id),
    [kept.id],
  )
  assert.throws(() => q.create(a, 'ordinary'), /used/)
  assert.ok(readFileSync(path).length)
  h.advance(89 * day)
  assert.equal(q.report(kept.id), true)
  h.advance(89 * day)
  assert.equal(q.report(kept.id), false)
  h.advance(day)
  q.expire()
  assert.throws(() => readFileSync(path), /ENOENT/)
  q = h.open()
  q.rebuildPublic()
  assert.deepEqual(q.list(), [])
  assert.equal(q.get(kept.id), null)
  assert.equal(
    h.db
      .prepare(
        'SELECT count(*) n FROM publications WHERE last_activity IS NOT NULL OR retry IS NOT NULL',
      )
      .get().n,
    0,
  )
})
test('public search tolerates possessives and separated keywords, keeping all terms required', async (t) => {
  const h = fixture(t),
    q = h.open()
  const a = q.create(
    { ...input(), question: 'How has Seoul’s cycling culture changed the city?' },
    'A',
  )
  const b = q.create({ ...input(), question: 'Has Oslo expanded the cycling network?' }, 'B')
  while (await q.tick()) {}
  for (const phrase of [
    'Seoul cycling',
    'cycling Seoul',
    'Seoul’s city',
    'Seoul cycl',
    '"Seoul" cycling',
  ])
    assert.deepEqual(
      q.list(phrase).map((v) => v.id),
      [a.id],
      phrase,
    )
  assert.deepEqual(
    q.list('Oslo cycling').map((v) => v.id),
    [b.id],
  )
  assert.deepEqual(q.list('Oslo Seoul'), [])
  assert.deepEqual(q.list('Seoul OR Oslo'), [])
})
