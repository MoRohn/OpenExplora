import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { queue } from '../engine/queue.mjs'
import { pack, verify } from '../engine/record.mjs'
import { documents } from '../web/outputs.js'
import { infer } from '../web/plans.js'
import { storerooms, featuredStudies, studyStage, studyInputs } from '../web/featured-studies.js'

test('featured studies run, fork and verify both experiments from built-in evidence', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'oe-studies-'))
  const db = queue(dir, 'test', false, { pressure: () => '' })
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  for (const study of featuredStudies) {
    let parent = null
    for (const followup of [false, true]) {
      const input = studyInputs(study, followup)
      const plan = infer(input.question, input.sources)
      assert.equal(plan.method, study.art === 'kelp' ? 'matched' : 'procedure')
      const { id } = db.create({ ...input, plan, parent })
      while (await db.tick()) {}
      const r = db.get(id)
      assert.equal(r.status, 'complete', r.reason)
      assert.equal(r.parent, parent)
      assert.deepEqual(studyStage(r), { study, followup })
      const pkg = pack(r)
      verify(pkg)
      assert.ok(documents(pkg)['finding.md'])
      const a = r.steps.at(-1).artifact
      if (study.art === 'amphora') {
        const file = followup ? 'revised' : 'first'
        const saved = JSON.parse(readFileSync(`examples/port-pottery/${file}.json`, 'utf8'))
        verify(saved)
        assert.equal(r.question, saved.record.question)
        assert.deepEqual(r.sources, saved.record.sources)
        assert.deepEqual(a.result, saved.record.steps.at(-1).artifact.result)
        const { predictions } = a.result
        const checks = predictions.filter((row) => row.stage === 'confirmation')
        assert.equal(checks.length, followup ? 5 : 3)
        assert.ok(checks.every((row) => row.pass === followup))
        assert.deepEqual(
          checks.map((row) => row.prediction),
          followup ? [8, 9, 7, 10, 9] : [4, 2, 8],
        )
        assert.ok(documents(pkg)['predictions.csv'])
      } else if (study.art === 'shield') {
        assert.deepEqual(a.result.weak, followup ? [] : ['A8'])
        assert.equal(a.result.branch, followup ? 'sign check' : 'median')
        assert.equal(a.result.mean < 0, followup)
      } else {
        assert.equal(a.reversed, !followup)
        assert.deepEqual(
          a.matched.map((x) => x.delta),
          [-2, -2, -2],
        )
      }
      parent = id
      input.sources[0].text += ' '
      assert.equal(studyStage(input), undefined)
      assert.equal(studyStage({ ...r, question: 'Different question' }), undefined)
      assert.equal(studyStage({ ...r, sources: r.sources.slice(1) }), undefined)
    }
  }
})

test('catalog minima agree with every feasible rim and base pairing', () => {
  for (const [room, sherds, whole, rims, bases, minimum] of storerooms) {
    assert.ok(sherds >= rims + bases)
    const counts = Array.from(
      { length: Math.min(rims, bases) + 1 },
      (_, paired) => whole + rims + bases - paired,
    )
    assert.equal(Math.min(...counts), minimum, room)
  }
})
