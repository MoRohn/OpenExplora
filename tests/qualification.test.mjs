import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { annualAudit } from '../engine/cohort.mjs'
import { queue } from '../engine/queue.mjs'
import { routePlan } from '../web/guide.js'
import { transfer } from '../web/research-fixtures.js'
import { directive, verify, pack } from '../engine/record.mjs'
import { documents } from '../web/outputs.js'
import { story } from '../web/exhibit.js'
const load = (path) => readFileSync(new URL('../' + path, import.meta.url))
test('only the pinned, attributed cohort and checkpoint reproduce all audit groups', () => {
  const report = annualAudit()
  const ref = JSON.parse(load('docs/learning/annual.json')).transfer
  assert.equal(report.summary.n, 6393)
  for (const key of ['current', 'ref']) {
    assert.deepEqual(report.summary[key], ref.summary[key])
    for (const [name, group] of Object.entries(ref.indicators))
      assert.deepEqual(report.indicators[name][key], group[key])
  }
  for (const file of ['annual-v2.json', 'external.json', 'protocol.json', 'external.json.gz']) {
    assert.throws(() => annualAudit((f) => (f.endsWith(file) ? Buffer.from('{}') : load(f))))
  }
})
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'oe-qualification-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
test('a newer Library cannot be migrated by an older service', (t) => {
  const path = setup(t),
    db = new DatabaseSync(join(path, 'archive.sqlite'))
  db.exec('PRAGMA user_version=42')
  assert.throws(() => queue(path, 'old'), /newer OpenExplora/)
  assert.equal(db.prepare('SELECT count(*) n FROM sqlite_master').get().n, 0)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 42)
  db.close()
})
test('a linked study uses the selected reference policy and replays both outcomes', async (t) => {
  const q = queue(setup(t), 'check')
  try {
    for (const direct of [true, false]) {
      const plan = {
        ...routePlan(transfer.question, transfer.sources),
        method: 'research',
        brief: true,
        study: 'research/1',
        ...(direct ? { links: 'direct' } : {}),
      }
      const { id } = q.create({ ...transfer, plan })
      while (await q.tick()) {}
      const pkg = pack(q.get(id))
      verify(pkg)
      assert.equal(pkg.story.analysis.status, direct ? 'unavailable' : 'supported')
      assert.equal(
        pkg.record.steps[0].artifact.policy,
        direct ? 'direct-links/1' : 'coverage-links/1',
      )
    }
  } finally {
    q.close()
  }
})
test('classification locks feature order, abstains on accuracy, counts ties and exports the two predictions', async (t) => {
  const q = queue(setup(t), 'check')
  const question = 'Would a nearest neighbor classifier change with fewer features?'
  const sources = ['Class,x,y,z\nA,0,0,0\nB,2,0,10', 'Sample,x,y,z\nq,1,0,10'].map((text) => ({
    text,
    label: 'Test',
    kind: 'Table',
    locator: 'Manual',
  }))
  const plan = routePlan(question, sources)
  try {
    assert.equal(plan.method, 'classifier')
    for (const text of [
      'Sample,x,z,y\nq,1,0,10',
      'Sample,x,y,z\nq,1,,10',
      'Sample,x,y,z\nq,1,0,10\nq,2,0,8',
      'Sample,x,y,z,Class\nq,1,0,10,A',
    ]) {
      assert.throws(() =>
        directive({ question, sources: [sources[0], { ...sources[1], text }], plan }),
      )
    }
    const { id } = q.create({ question, sources, plan })
    while (await q.tick()) {}
    const pkg = pack(q.get(id))
    assert.equal(verify(pkg).verified, 2)
    const x = pkg.story.decision.artifact.predictions[0]
    assert.deepEqual([x.first.ties, x.first.label, x.all.label], [2, 'A', 'B'])
    assert.match(pkg.story.decision.limitation, /accuracy/)
    assert.match(story(pkg.story), /Test predictions/)
    assert.match(documents(pkg)['predictions.csv'], /q.*A.*B/)
  } finally {
    q.close()
  }
})
