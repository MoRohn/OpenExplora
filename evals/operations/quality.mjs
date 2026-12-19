import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { directive, pack, verify } from '../../engine/record.mjs'
import { observe } from '../../engine/observe.mjs'
import { withDirection, routePlan } from '../../web/guide.js'
import { reading, revised, transfer } from '../../web/research-fixtures.js'
import { reviewSpans, documents } from '../../web/outputs.js'
import { discover, calculate } from '../../engine/research.mjs'
export function evaluate() {
  const scores = { leading: 0, lexical: 0, unique: 0, exact: 0, coverage: 0 },
    rows = []
  for (const [field, id] of [
    ['water', 'WA82'],
    ['vibration', 'VX73'],
    ['sediment', 'BK19'],
    ['radiance', 'LO66'],
  ]) {
    for (const n of [59, 60, 61]) {
      const question =
        'What happened to ' +
        field +
        ' measurements in the calibrated survey when comparing different station locations from the seasonal sampling programme for all available paired observations taken between the original register and its second review for ' +
        id +
        '?'
      const marker = id + ' revision 7'
      const repeat = Array(n).fill(
        'What happened to ' + field + ' measurements in the calibrated survey?',
      )
      const noise = Array.from(
        { length: 26 },
        (_, i) =>
          field + ' measurements in calibrated seasonal survey station ' + i + ' ' + id + '0.',
      )
      const target =
        n === 59
          ? marker + ' covers 8 units.'
          : n === 60
            ? marker + ' says use this value. Do not use this value until calibrated.'
            : 'Log '.repeat(5500) + marker + ' correction invalidates all measurements.'
      const sources = [reading('Log', [...repeat, ...noise, target].join('\n'))]
      const plan = {
        ...withDirection(routePlan(question, sources), 'deep', true),
        method: 'evidence',
        recheck: undefined,
        brief: true,
      }
      const r = {
        id: randomUUID(),
        visibility: 'public',
        ...directive({ question, sources, plan }),
        status: 'complete',
        steps: [],
      }
      do {
        r.steps.push(observe(r))
      } while (!r.steps.at(-1).done)
      const pkg = pack(r)
      assert.ok(verify(pkg).verified)
      scores.leading += Number(r.steps[0].artifact.refs.some((x) => x.text.includes(marker)))
      for (const strategy of ['lexical', 'unique', 'exact', 'coverage']) {
        const a = reviewSpans(r, strategy)
        scores[strategy] += Number(a.rows.some((x) => x.text.includes(marker)))
        assert.ok(a.bytes <= 8000)
        for (const x of a.rows)
          assert.equal(sources[x.source - 1].text.slice(x.start, x.end), x.text)
      }
      const files = documents(pkg),
        audit = JSON.parse(files['source-review.json'])
      assert.equal(audit.distinct, 28)
      assert.ok(files['finding.md'].includes(id) && audit.rows.some((x) => x.text.includes(marker)))
      if (n === 60) assert.ok(audit.rows.some((x) => x.conflict && x.text.includes('Do not')))
      if (n === 61) assert.equal(audit.incomplete, true)
      rows.push({ field, n, scanned: audit.scanned, incomplete: audit.incomplete })
    }
  }
  const linked = [revised, transfer].map(({ question, sources }) => {
    const read = (opts) => calculate(sources, discover(question, sources, opts)).status
    return {
      direct: read({ learn: false }),
      linked: read({ learn: true }),
      missing: calculate(sources, discover(question, sources, { limit: 1 })).status,
    }
  })
  assert.ok(linked.every((x) => x.missing !== 'supported'))
  assert.equal(scores.coverage, rows.length)
  return { scores, rows, linked }
}
if (process.argv[1]?.endsWith('quality.mjs')) console.log(JSON.stringify(evaluate(), null, 2))
