import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { compose } from '../web/story.js'
import { story } from '../web/exhibit.js'
import { samples, infer } from '../web/plans.js'
import { pack, verify, directive } from '../engine/record.mjs'
import { observe } from '../engine/observe.mjs'
function run(i, options = {}, sources = structuredClone(samples[i].sources)) {
  const question = samples[i].question
  const r = {
    id: randomUUID(),
    ...directive({ question, sources, plan: { ...infer(question, sources), ...options } }),
    steps: [],
    visibility: 'local',
    status: 'complete',
  }
  do {
    r.steps.push(observe(r))
  } while (!r.steps.at(-1).done)
  return r
}
test('every evidence target resolves, versions and checks survive serialization', () => {
  for (const r of [run(0), run(1), run(2), run(0, { method: 'retrieval' }), run(0, { max: 4 })]) {
    const pkg = pack(r)
    verify(JSON.parse(JSON.stringify(pkg)))
    const s = pkg.story,
      html = story(s)
    for (const [, id] of html.matchAll(/data-evidence="([^"]+)"/g))
      assert.equal(s.exhibits.filter((e) => e.id === id).length, 1)
    pkg.story.title = 'Changed'
    assert.throws(() => verify(pkg), /Presentation/)
  }
})
test('altered values remove the solar fixture and stale calculations fail', () => {
  const r = run(1),
    s = compose(r)
  assert.match(s.caption, /33.33%/)
  assert.equal(s.cues.length, 3)
  r.sources[0].text = r.sources[0].text.replace('Clear,20', 'Clear,2')
  assert.throws(() => compose(r), /Evidence/)
  const changed = compose(run(1, {}, r.sources))
  assert.equal(changed.cues.length, 0)
  assert.doesNotMatch(changed.title, /Lower average/)
  const withdrawn = compose(run(1, {}, r.sources.slice(0, 1)))
  assert.equal(withdrawn.quote, undefined)
  assert.doesNotMatch(story(withdrawn), /cut our rooftop|roof.svg/)
  const missing = run(2)
  missing.sources.pop()
  assert.throws(() => compose(missing))
})
test('item identities and lower bound change with the constraint', () => {
  const s = compose(run(0, { weights: [2, 5, 2, 3, 2, 6], limit: 2 }))
  assert.match(s.title, /three boxes/)
  assert.match(s.proof, /6 items/)
  for (const side of s.layout)
    assert.equal(new Set(side.bins.flatMap((x) => x.items.map((y) => y.id))).size, 6)
})
test('removing the best selection changes the recommendation', () => {
  const r = run(0, { method: 'retrieval' }),
    failure = compose(r)
  const a = r.steps.at(-1).artifact
  a.chosen = { ...a.baseline, whitespaceTokens: 35 }
  a.passed = true
  const success = compose(r)
  assert.notEqual(success.title, failure.title)
  assert.doesNotMatch(story(success), /Children pay nothing/)
  assert.match(story(failure), /Children pay nothing/)
})
test('hostile passage markup stays text', () => {
  const sources = structuredClone(samples[2].sources)
  sources[0].text = '<img onerror=alert(1)>'
  const html = story(compose(run(2, {}, sources)))
  assert(!html.includes('<img onerror'))
})
test('all seven examples produce verifiable findings with real references', () => {
  for (let i = 0; i < samples.length; i++) {
    const pkg = pack(run(i))
    verify(pkg)
    for (const [, id] of story(pkg.story).matchAll(/data-evidence="([^"]+)"/g))
      assert(pkg.story.exhibits.some((x) => x.id === id))
  }
})
test('a comparison star and an amended holdout change the conclusion', () => {
  const r = run(3)
  assert.equal(r.steps[1].artifact.period, 4)
  assert.deepEqual(r.steps[1].artifact.predictions, [19, 23])
  assert.equal(r.steps[2].artifact.shared.length, 6)
  const sources = structuredClone(samples[3].sources)
  sources[0].text = sources[0].text.replace('23,98.1', '23,100')
  assert.equal(run(3, {}, sources).steps.at(-1).artifact.confirmed, false)
})
test('time of day and depth both reverse the pooled comparison', () => {
  for (const i of [4, 6]) {
    const r = run(i)
    assert.equal(r.plan.method, 'matched')
    assert.equal(r.steps.at(-1).artifact.reversed, true)
  }
})

import { documents, sensitivity } from '../web/outputs.js'
import { renderReport } from '../web/exhibit.js'
test('sensitivity rows and draft links resolve and replay for every subject', () => {
  for (const r of [
    ...samples.map((_, i) => run(i)),
    run(0, { max: 4 }),
    run(0, { weights: [6, 5, 3, 2, 2, 2], limit: 2 }),
  ]) {
    const original = structuredClone(r)
    const pkg = pack(r),
      c = pkg.challenge,
      s = pkg.story
    assert.ok(c.rows.length)
    assert.deepEqual(original, r)
    const files = documents(pkg)
    const html = renderReport(s, r, null, c, '', '')
    assert.ok(html.includes(sensitivity(c)))
    for (const row of c.rows) {
      assert.ok(Number.isFinite(row.value))
      assert.ok(files['evidence/' + row.ref + '.txt'])
      assert.ok(html.includes('id="e-' + row.ref + '"'))
      assert.ok(files['finding.md'].includes('](#' + row.ref + ')'))
    }
    c.rows[0].value++
    assert.throws(() => verify(pkg), /Sensitivity/)
  }
})
test('post-run checks keep the quality rule and the original comparison intact', () => {
  const packRows = pack(run(0)).challenge.rows
  assert.equal(packRows.find((r) => r.label === '10 kg · 2 max').value, 0)
  assert.equal(packRows.find((r) => r.label === '10 kg · any count').value, 1)
  assert.ok(pack(run(1)).challenge.rows.every((x) => x.value > 0))
  assert.deepEqual(
    pack(run(5)).challenge.rows.map((x) => x.value),
    [3, 5, 5, 6],
  )
  assert.equal(pack(run(4)).challenge.rows.at(-1).value, -2)
})
test('untrusted passages in the draft stay in a code block and CSV cells are inert', () => {
  const src = structuredClone(samples[2].sources)
  src[0].text = '<script>bad()</script>\r# Heading'
  const p = pack(run(2, {}, src))
  p.question = '[title](javascript:alert(1))'
  p.challenge.rows[0].label = '  =1+1'
  const out = documents(p)
  assert.match(out['sensitivity.csv'], /"'  =1\+1"/)
  assert.doesNotMatch(out['comparison.svg'], /<script>/)
  assert.doesNotMatch(out['finding.md'], /\n# Heading/)
})
