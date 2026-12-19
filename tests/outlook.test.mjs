import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { queue, worker } from '../engine/queue.mjs'
import { pack, verify, hash, directive } from '../engine/record.mjs'
import { parseSeries, opening, publicPolicy, checkpoint } from '../engine/outlook.mjs'
import { infer } from '../web/plans.js'
import { fieldStudies } from '../web/field-studies.js'
import { documents } from '../web/outputs.js'
import { improve, score } from '../learning/annual.mjs'
import { cases, protocol } from '../evals/annual/data.mjs'
import { readings, sensor } from '../evals/annual/sensors.mjs'
import { trial, blank } from '../engine/annual-policy.mjs'
import { execFileSync } from 'node:child_process'
const read = (p) => JSON.parse(readFileSync(p))
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'oe-series-'))
  const db = queue(dir, 'test', false, { pressure: () => '' })
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return {
    dir,
    db,
    async run(x) {
      const { id } = db.create({ ...x, plan: { ...infer(x.question, x.sources), brief: true } })
      while (await db.tick()) {}
      const r = db.get(id)
      assert.equal(r.status, 'complete', r.reason)
      const pkg = pack(r)
      verify(JSON.parse(JSON.stringify(pkg)))
      return pkg
    },
  }
}
test('every new example executes, replays and exports, including sensitivity and negative findings', async (t) => {
  const { run, db } = setup(t)
  const methods = []
  for (const x of fieldStudies) {
    const p = await run(x)
    methods.push(p.record.plan.method)
    const f = documents(p)
    assert.ok(f['decision.json'])
    assert.notEqual(p.story.decision.artifact.type, 'collection protocol')
    if (p.story.type !== 'outlook') continue
    const a = p.story.decision.artifact
    assert.equal(db.lessons.inspect(p.record.id).state, 'evidence')
    assert.equal(f['predictions.csv'].trim().split('\n').length, a.count + 1)
    const xs = parseSeries(x.sources).values
    assert.equal(
      a.baseline,
      xs.slice(10).reduce((s, v, i) => s + Math.abs(v - xs[i + 9]), 0) / a.count,
    )
    assert.ok(
      a.rows.every(
        (r) =>
          r.increase >= 0 &&
          r.increase <= 1 &&
          r.brier === (r.increase - Number(r.actual > r.carry)) ** 2,
      ),
    )
    assert.equal(a.checkpoint, checkpoint)
    p.record.steps.at(-1).artifact.rows[0].actual++
    p.sha256 = hash(JSON.stringify(p.record))
    await assert.rejects(worker('verify', p))
  }
  assert.deepEqual(methods.slice(0, 3), ['outlook', 'discovery', 'procedure'])
})
test('changing a future observation cannot change the first prediction, gaps and unsupported schemas fail closed', () => {
  const x = structuredClone(fieldStudies[0])
  const first = opening(x.sources)
  x.sources[0].text = x.sources[0].text.replace('60,49', '60,999')
  assert.deepEqual(first, opening(x.sources))
  for (const edit of ['60,', '61,10', '60,0xFF', '60,NaN', '60,1,9', '60,Infinity', '60,1e30']) {
    const sources = [{ ...x.sources[0], text: x.sources[0].text.replace('60,999', edit) }]
    assert.throws(() => directive({ ...x, sources, plan: infer(x.question, sources) }))
  }
  assert.throws(() => parseSeries([...x.sources, ...x.sources]))
  assert.equal(infer('Compare group averages.', x.sources).method, 'table')
})
test('public policies reproduce held-out scores without private records and retain annual behavior', () => {
  const w = publicPolicy()
  assert.equal(hash(JSON.stringify(w)), checkpoint)
  const a = read('docs/learning/annual.json'),
    s = read('docs/learning/sensors.json')
  assert.equal(s.weights, checkpoint)
  const p = blank()
  assert.equal(
    hash(
      JSON.stringify({
        level: w.level.slice(0, p.level.length).map((v) => v.slice(0, p.direction.length)),
        direction: w.direction.slice(0, p.direction.length),
      }),
    ),
    a.weights,
  )
  const train = cases('training', 'expanded'),
    probe = cases('qualification', 'expanded')
  const ids = new Set(train.concat(probe).map((c) => c.iso))
  assert.throws(() => cases('training', 'external'))
  assert.equal(new Set(Object.values(protocol.countryBuckets).flat()).size, 10)
  const sensors = readings('audit')
  assert.ok(sensors.every((c) => c.slot >= sensor.audit[2] + 10))
  for (const [report, rows] of [
    [a, cases('audit', 'external')],
    [s, sensors],
  ]) {
    if (report === a) assert.ok(rows.every((c) => !ids.has(c.iso) && c.year > 2015))
    assert.equal(report.transfer.summary.n, rows.length)
    const actual = score(w, rows)
    for (const key of ['level', 'direction']) {
      assert.ok(Math.abs(report.transfer.summary.current[key] - actual[key]) < 1e-8)
      for (const run of report.transfer.replications.filter((x) => x.mode === 'adaptive'))
        assert.ok(run.final[key] < run.first[key])
    }
  }
  assert.equal(a.transfer.passes, false)
  assert.equal(s.transfer.passes, true)
})
test('private forecast windows keep probes separate and revoke the controller lineage', async (t) => {
  const { dir, db, run } = setup(t)
  const ledger = db.lessons
  let first, previous
  for (let round = 0; round < 3; round++) {
    const records = []
    for (let i = 0; i < 4; i++) {
      const x = structuredClone(fieldStudies[3])
      const xs = Array.from({ length: 14 }, (_, j) => (round * 4 + i) * 100 + j * 2 + (j % 3))
      x.sources[0].text = 'Year,Test\n' + xs.map((v, i) => [2000 + i, v]).join('\n')
      const p = await run(x)
      first ??= p.record.id
      records.push(xs)
    }
    const win = ledger.reserve(),
      refs = JSON.parse(win.inputs)
    assert.equal(refs[0].controller, previous)
    assert.ok(refs.every((x) => x.family === 'annual'))
    const path = join(dir, 'private', win.id)
    const input = {
      role: 'annual',
      records,
      parent: refs[0].parent,
      arms: previous ? ledger.parent(previous).arms : undefined,
    }
    const child = () =>
      JSON.parse(
        execFileSync(process.execPath, ['learning/local-series.mjs', path], {
          input: JSON.stringify(input),
        }),
      )
    const { mkdirSync } = await import('node:fs')
    mkdirSync(path, { recursive: true })
    const result = child()
    assert.deepEqual(result, child())
    assert.equal(
      result.arms.reduce((s, a) => s + a.n, 0),
      round + 1,
    )
    assert.equal(result.weights, hash(readFileSync(join(path, 'candidate.json'))))
    assert.notEqual(result.weights, checkpoint)
    assert.ok(ledger.finish(win, result))
    previous = win.id
  }
  ledger.revoke(first)
  assert.equal(ledger.status().last.state, 'revoked')
  assert.ok(!existsSync(join(dir, 'private', previous)))
})
test('both policies retain their parent on a tied probe', () => {
  const c = trial(Array(10).fill(8), 8)
  const result = improve({
    parent: blank(),
    train: [c],
    probe: [trial(Array(10).fill(7), 8)],
    seed: 17,
  })
  assert.deepEqual(result.accepted, { level: false, direction: false })
  assert.deepEqual(result.model, blank())
})
