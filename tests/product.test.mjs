import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { queue } from '../engine/queue.mjs'
import { fieldDesk } from '../web/field-desk.js'
import { periods } from '../web/seoul.js'
import { seoulEvidence } from '../web/plans.js'
import { routePlan } from '../web/guide.js'
import { directive, pack, verify, hash, accepted } from '../engine/record.mjs'
import { observe } from '../engine/observe.mjs'
import { documents } from '../web/outputs.js'
const study = (month = '2018-04', window = 'all') => {
  const question = 'Did the count change?'
  const sources = [{ text: periods[month], kind: 'Data', locator: 'Snapshot', label: 'Events' }]
  return {
    question,
    sources,
    plan: { ...routePlan(question, sources), window },
    consent: true,
    ticket: randomUUID(),
  }
}
function open(t, demo = false, clock = Date.now) {
  const dir = mkdtempSync(join(tmpdir(), 'oe-hour-'))
  let q
  const reset = () => {
    q?.close()
    return (q = queue(dir, 'test', demo, { pressure: () => '', clock }))
  }
  t.after(() => {
    q?.close()
    rmSync(dir, { force: true, recursive: true })
  })
  return [reset(), reset]
}
async function drain(q) {
  for (let i = 0; i < 80; i++) if (!(await q.tick())) return
  assert.fail('queue did not settle')
}
function run(input) {
  const r = {
    ...directive(input),
    id: randomUUID(),
    visibility: 'local',
    steps: [],
    status: 'complete',
  }
  r.accepted = accepted(r)
  while (!r.steps.at(-1)?.done) r.steps.push(observe(r))
  const p = pack(r)
  verify(p)
  return p
}
test('hourly pair alignment reproduces the independent oracle, including opposite outcomes', () => {
  const expected = JSON.parse(readFileSync('evals/product/expected.json'))
  for (const month in periods)
    for (const window of ['all', 'morning', 'evening']) {
      const p = run(study(month, window)),
        a = p.story.decision.artifact
      assert.deepEqual([a.raw, a.paired, a.count], expected[month + window])
      assert.equal(documents(p)['paired.csv'].split('\n').length, a.eligible + 2)
      assert.equal(a.checks.length, 7)
    }
  const p = run(study())
  p.record.accepted.network = true
  p.sha256 = hash(JSON.stringify(p.record))
  assert.throws(() => verify(p), /scope/)
  const d = study()
  d.sources[0].text = d.sources[0].text.replace(/,\d+,Yes/, ',0,Yes')
  assert.equal(run(d).story.decision.artifact.count, 144)
  d.sources[0].text = d.sources[0].text.replace(',0,Yes', ',0,?')
  assert.equal(run(d).story.decision.artifact.valid, false)
  d.sources[0].text = d.sources[0].text.replace('2018-04-02', '2018-04-03')
  assert.throws(() => run(d))
})
test('the no-run Demo matches both checked weekly comparisons and handles public receipts', () => {
  const a = run(study()).story.decision.artifact
  const buttons = { btn: (action) => action, primary: (action) => action, esc: String }
  const web = fieldDesk({ ...buttons, demo: true })
  const local = fieldDesk({ ...buttons, demo: false })
  for (const [paired, totals, change, count] of [
    [false, a.raw, a.change, a.eligible],
    [true, a.paired, a.adjusted, a.count],
  ]) {
    const view = web.comparison(paired)
    assert.equal(view, local.comparison(paired))
    assert.ok(view.includes('Rentals ' + change))
    assert.ok(view.includes(count + ' hours per week'))
    assert.deepEqual(
      [...view.matchAll(/value="(\d+)"/g)].map((m) => +m[1]),
      totals,
    )
  }
  assert.match(web.demoActions(null), /^field/)
  assert.match(web.demoActions({ run: 'abc' }), /^open:abc/)
  assert.doesNotMatch(web.demoActions({ run: 'abc', withdrawn: true }), /open:|field/)
  assert.match(local.demoActions(null), /^field/)
})

test('public admission survives retry, restart and withdrawal with time and capacity limits', async (t) => {
  let now = Date.now()
  let [q, reset] = open(t, true, () => now)
  const d = study(),
    id = q.create(d, 'one').id
  q = reset()
  assert.equal(q.create(d, 'one').id, id)
  assert.throws(() => q.create({ ...d, question: 'Changed' }, 'one'))
  for (let i = 0; i < 3; i++) q.create(study(), String(i))
  assert.throws(() => q.create(study(), 'other'), /busy/)
  now += 61000
  await drain(q)
  assert.equal(q.get(id).status, 'stopped')
  q.report(id)
  q.remove(id)
  assert.throws(() => q.create(d, 'one'))
  now += 86400000
  q.expire()
  assert.equal(q.list().length, 3)
  assert.throws(() => q.create(d, 'one'), /used/)
  assert.ok(q.create(d, 'new session'))
})
test('the same method tests a prediction in November and wakes only for corrections to that series', async (t) => {
  let [q, reset] = open(t)
  const d = study('2018-11')
  d.sources.push(study().sources[0])
  d.plan.mode = 'keep'
  const root = q.create(d)
  await drain(q)
  const original = q.get(root.id)
  assert.equal(original.status, 'complete', JSON.stringify(original.reason))
  assert.equal(pack(original).story.decision.artifact.transfer, false)
  const amendment = (target, n) => {
    const c = study('2018-11')
    c.sources[0] = {
      ...c.sources[0],
      kind: 'Correction',
      locator: 'Hours revision ' + target,
      text: c.sources[0].text.replace(/,\d+,Yes/, ',' + n + ',Yes'),
    }
    q.create(c)
  }
  amendment('a'.repeat(64), 10)
  await drain(q)
  assert.equal(q.archive.status(root.id).revision, 1)
  for (let i = 0; i < 2; i++) amendment(original.sources[0].sha256, 50000)
  q = reset()
  await drain(q)
  const s = q.archive.status(root.id)
  assert.equal(s.revision, 2, JSON.stringify([s.history, s.reason, q.list()]))
  const revised = q.get(s.current)
  assert.equal(verify(pack(revised)).verified, 4)
  assert.deepEqual(q.get(root.id), original)
  assert.equal(q.archive.checkRefs(revised), 1)
  for (const n of [30, 40]) amendment(revised.sources[0].sha256, n)
  await drain(q)
  assert.match(q.archive.status(root.id).reason, /Conflicting/)
  assert.equal(q.archive.status(root.id).revision, 2)
})
test('a second domain uses only column semantics, including a missing comparison group', () => {
  const { text, answer } = JSON.parse(readFileSync('evals/product/penguins.json'))
  const sources = [{ text, label: 'Annotations', kind: 'CSV', locator: 'Source rows' }]
  const question = 'Could different sampling sites explain the observed difference in body mass?'
  const plan = { ...routePlan(question, sources), brief: true }
  assert.equal(plan.method, 'matched')
  const result = run({ question, sources, plan })
  for (const x of result.story.comparisons) assert.ok(Math.abs(x.delta - answer[x.name]) < 1e-8)
  assert.equal(result.story.comparisons.length, 4)
  sources[0].text = text
    .split('\n')
    .filter((l) => !l.includes(',female,') || !l.endsWith('Biscoe'))
    .join('\n')
  const uncertain = run({ question, sources, plan })
  assert.match(uncertain.record.steps.at(-1).observation, /lacks a comparison group/)
})
test('the bundled Covenant and expanded README preserve the reviewed 730caa6 promises', () => {
  const page = readFileSync('web/covenant/index.html', 'utf8')
  const lines = [...page.matchAll(/<(?:h2|p)>([\s\S]*?)<\/(?:h2|p)>/g)].slice(2).map((m) =>
    m[1]
      .replace(/<[^>]*>/g, ' ')
      .trim()
      .replace(/\s+/g, ' '),
  )
  assert.equal(
    hash(lines.join('\n')),
    '179e8f0566c1a84b6141d8a724ddbc0840f9acac456f7d97c66567e5507cabcd',
  )
  const readme = readFileSync('README.md', 'utf8')
  for (const line of lines) assert.ok(readme.includes(line))
})
test('simulated device gates retain the core and reduce residency', async () => {
  const { device } = await import('../engine/mac-setup.mjs')
  for (const ram of [8, 16, 24, 32, 48]) {
    const pc = device(ram, '26.2', 55, 80, false, true)
    assert.equal(pc.capable, ram >= 24)
    assert.equal(pc.workers, 1)
    assert.equal(pc.context, ram >= 48 ? 16384 : ram >= 24 ? 8192 : 0)
    assert.equal(pc.retention, ram >= 48 ? 90 : 15)
  }
  assert.equal(device(48, '26.1', 58, 90, false, true).capable, false)
  assert.match(device(48, '26.2', 58, 12, false, true).reason, /headroom/)
  assert.match(device(48, '26.2', 58, 75, true, true).reason, /headroom/)
  assert.match(device(48, '26.2', 8, 72, false, true).reason, /free/)
})
test('a verified legacy handoff stays read-only, even on restart', async (t) => {
  let [q, reset] = open(t)
  const original = JSON.parse(readFileSync('examples/public.json'))
  assert.ok(verify(original).verified)
  const r = original.record
  const input = { ...r, parent: r.id }
  const replay = q.create(input, '', null, r)
  assert.equal(replay.accepted.operation, 'read-only replay')
  assert.equal(replay.accepted.results, 0)
  assert.equal(q.archive.status(replay.id), null)
  q = reset()
  assert.equal(q.create(input, '', null, r).id, replay.id)
  assert.throws(() => q.control(replay.id, 'resume'))
  assert.equal(verify(pack(q.get(replay.id))).verified, verify(original).verified)
})

test('Seoul daily distributions match the independent source totals and stay separate from the selected weekly hours', () => {
  const expected = JSON.parse(readFileSync('evals/product/riding.json'))
  for (const [month, oracle] of Object.entries(expected)) {
    for (const window of ['all', 'morning', 'evening']) {
      const d = study(month, window)
      d.plan.city = seoulEvidence
      const result = run(d)
      const { profile, growth } = result.story.decision.artifact.city
      assert.deepEqual(profile.groups, oracle.groups)
      assert.equal(profile.stable, oracle.stable)
      assert.equal(profile.checks.length + profile.excluded.length, 14)
      assert.deepEqual(profile.pattern, [1, 1])
      assert.equal(growth.rides, 43850000 / 1611000)
      assert.equal(growth.stations, 2800 / 300)
      assert.equal(documents(result)['riding-hours.csv'].trim().split('\n').length, 25)
    }
  }
  const d = study('2018-11')
  d.plan.city = structuredClone(seoulEvidence)
  d.sources.push(study().sources[0])
  const { city, transfer } = run(d).story.decision.artifact
  assert.equal(city.repeats, true)
  assert.equal(transfer, false)
  d.plan.city.later.ridesApprox = 10
  assert.throws(() => run(d), /reviewed city reports/)
})
test('the city finding responds to corrected evidence and withholds a pattern without weekend rides', () => {
  const d = study()
  d.plan.city = seoulEvidence
  d.sources[0].kind = 'Correction'
  const replaceWeekends = (n) =>
    periods['2018-04']
      .split('\n')
      .map((s, i) => {
        if (!i) return s
        const [date, h, count, flag] = s.split(',')
        if (![0, 6].includes(new Date(date).getUTCDay())) return s
        return [date, h, h === '8' ? n : 0, flag].join(',')
      })
      .join('\n')
  d.sources[0].text = replaceWeekends(150)
  assert.deepEqual(run(d).story.decision.artifact.city.profile.pattern, [-1, -1])
  d.sources[0].text = replaceWeekends(0)
  const empty = run(d)
  assert.equal(empty.story.decision.artifact.city.profile.pattern, null)
  assert.match(empty.story.title, /Too few/)
  d.sources[0].kind = 'Unrelated log'
  assert.throws(() => run(d), /reviewed city reports/)
})
