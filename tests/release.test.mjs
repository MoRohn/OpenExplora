import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { queue } from '../engine/queue.mjs'
import { verify, pack, hash } from '../engine/record.mjs'
import { routePlan, withDirection } from '../web/guide.js'
import { assemblyReceipt, verificationReceipt, learningScores } from '../web/metrics.js'
import { audit } from '../tools/public-rights.mjs'
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'oe-release-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
function series(n, hour = false) {
  const question = 'Forecast the next ' + (hour ? 'six-hour' : 'annual') + ' reading.'
  const sources = [
    {
      kind: 'Table',
      locator: 'Recorder',
      label: 'Monitor',
      text:
        (hour ? 'Hour' : 'Year') +
        ',Value (mg)\n' +
        Array.from({ length: n }, (_, i) =>
          [hour ? i * 6 : 1990 + i, i + 5 + (i % 3)].join(','),
        ).join('\n'),
    },
  ]
  return {
    question,
    sources,
    plan: withDirection(routePlan(question, sources), 'deep', true),
    ticket: crypto.randomUUID(),
    consent: true,
  }
}
test('No public parent, private handoff, ticket charge or attachment on a denied request', (t) => {
  const dir = temp(t),
    q = queue(dir, 'test', true)
  try {
    const data = series(23)
    for (const k of ['parent', 'draft', 'recall', 'revisionOf'])
      assert.throws(
        () => q.create({ ...data, [k]: crypto.randomUUID() }, 'owner'),
        /private Studio/,
      )
    assert.equal(q.receipt('owner'), undefined)
    assert.equal(q.list('').length, 0)
    assert.equal(q.create(data, 'owner').parent, null)
  } finally {
    q.close()
  }
})
test('Activity across a restart keeps a stable retry reference, accounts once and reports missing time', (t) => {
  const dir = temp(t),
    open = () => queue(dir, 'test', false, { exclusiveWriter: true })
  let q = open()
  const db = new DatabaseSync(join(dir, 'archive.sqlite'))
  try {
    const ref = crypto.randomUUID()
    q.beginActivity('review', ref)
    q.close()
    q = open()
    const done = q.beginActivity('review', ref)
    done()
    done()
    const r = q.create(series(23), '', null, null, null, { key: hash(ref), fingerprint: 'opaque' })
    assert.equal(q.prior(hash(ref)).run, r.id)
    const log = db.prepare('select * from activity where operation=?').all(hash(ref))
    assert.equal(log.length, 2)
    assert.notEqual(log[0].id, log[1].id)
    assert.equal(log[0].state, 'interrupted')
    assert.equal(log[0].ms, null)
    assert.equal(log[1].state, 'settled')
    assert.equal(
      db.prepare('select sum(ms) n from activity').get().n,
      db.prepare('select sum(ms) n from usage').get().n,
    )
    assert(!JSON.stringify(log).includes(ref))
  } finally {
    db.close()
    q.close()
  }
})
test('Annual and six-hour forecast denominators exclude history and the next unseen reading', async (t) => {
  const q = queue(temp(t), 'test', true, { pressure: () => '' })
  try {
    for (const [n, hour] of [
      [23, false],
      [38, true],
      [11, false],
    ]) {
      const data = series(n, hour),
        { id } = q.create(data, String(n))
      for (let i = 0; i < 8 && q.get(id).status !== 'complete'; i++) await q.tick()
      const r = q.get(id)
      assert.equal(r.status, 'complete')
      const proof = verify(pack(r))
      assert.equal(proof.cases, n - 10)
      const a = r.steps.at(-1).artifact
      assert.equal(a.rows.length, n - 10)
      const values = data.sources[0].text
        .split('\n')
        .slice(1)
        .map((x) => Number(x.split(',')[1]))
      const average = (f) => a.rows.reduce((s, x, i) => s + f(x, i + 10), 0) / (n - 10)
      assert.equal(
        average((x, i) => Math.abs(values[i] - x.value)),
        a.mae,
      )
      assert.equal(
        average((x, i) => (x.increase - Number(values[i] > values[i - 1])) ** 2),
        a.brier,
      )
      assert.equal(
        verificationReceipt(r, proof),
        'Verified 2 observations and ' + (n - 10) + ' forecast' + (n === 11 ? '' : 's') + '.',
      )
      assert.match(verificationReceipt(r, { verified: 2, cases: n }), /unavailable/)
    }
  } finally {
    q.close()
  }
})
test('Partial learning and assembly records never invent a unit or successful check', () => {
  for (const data of [{}, { feedback: {} }, { probes: 5, before: { level: NaN } }]) {
    assert.match(learningScores(data), /unavailable/)
    assert.match(assemblyReceipt(data), /unavailable/)
  }
  const scores = learningScores({
    probes: 13,
    before: { level: 0.4, direction: 0.1 },
    after: { level: 0.3, direction: 0.2 },
    accepted: { level: true, direction: false },
  })
  assert.match(scores, /13 held-out forecasts/)
  assert.match(scores, /Brier score for a rise 0.1000 → 0.2000/)
  assert.doesNotMatch(scores, /passed|undefined|NaN/)
  assert.equal(
    assemblyReceipt({ verified: true, inputs: 1, live: null }),
    'Verified evidence from 1 source edition. Embedded evidence only.',
  )
  assert.match(
    assemblyReceipt({ verified: true, inputs: 2, rows: 8, live: true }),
    /^Rebuilt 8 rows from 2 source editions/,
  )
})
test('Reviewed public files are exhaustive. Drift, unknown grants, missing notices and new data stop distribution', (t) => {
  const dir = temp(t),
    p = 'deploy/public-rights.json',
    manifest = JSON.parse(readFileSync(p))
  for (const f of [p, ...Object.keys(manifest.files), ...Object.keys(manifest.reviewInputs)]) {
    mkdirSync(dirname(join(dir, f)), { recursive: true })
    copyFileSync(f, join(dir, f))
  }
  assert.equal(audit(dir).files, Object.keys(manifest.files).length)
  const extra = join(dir, 'web/unreviewed.csv')
  writeFileSync(extra, 'data')
  assert.throws(() => audit(dir), /Unreviewed/)
  rmSync(extra)
  const sample = join(dir, 'web/seoul.js')
  writeFileSync(sample, 'new observations')
  assert.throws(() => audit(dir), /Changed file/)
  copyFileSync('web/seoul.js', sample)
  manifest.groups.seoul.terms = 'unknown'
  writeFileSync(join(dir, p), JSON.stringify(manifest))
  assert.throws(() => audit(dir), /Unknown grant/)
  copyFileSync(p, join(dir, p))
  rmSync(join(dir, 'web/vendor/fflate-LICENSE.txt'))
  assert.throws(() => audit(dir), /Unreviewed/)
})
