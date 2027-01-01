// This client runs inside the isolated Linux replica. No real inputs or production target.
import { routePlan, withDirection } from './web/guide.js'
import { featuredStudies, studyInputs } from './web/featured-studies.js'
import { initial, revised, reading } from './web/research-fixtures.js'
import { documents } from './web/outputs.js'
import { verify } from './engine/record.mjs'
import { setTimeout as sleep } from 'node:timers/promises'
import { readFileSync as read } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
const origin = process.env.OE_ORIGIN
assert.equal(origin, 'http://127.0.0.1:4332')
const { MIX = 'mixed', GAP = '5000', COUNT = '10', WINDOW = '60000' } = process.env
const cases = [
  'pottery',
  'shield',
  'correction',
  'kelp',
  'table',
  'uncertain',
  'original',
  'long',
  'shield',
  'correction',
]
function input(i) {
  const name = cases[i % cases.length]
  const mode = MIX === 'mixed' ? (i % 2 ? 'focused' : 'deep') : MIX
  let d
  if (['pottery', 'shield', 'kelp'].includes(name))
    d = studyInputs(featuredStudies[['pottery', 'shield', 'kelp'].indexOf(name)])
  else if (['original', 'correction'].includes(name))
    d = structuredClone(name === 'original' ? initial : revised)
  else {
    const text =
      name === 'uncertain'
        ? 'group,value\nA,?\nB,1'
        : 'group,value\n' +
          Array.from({ length: 180 }, (_, j) => (j % 2 ? 'B' : 'A') + ',' + j).join('\n')
    d = {
      question: 'Compare group A with B by mean value.',
      sources: [reading('trial', text, 'Table')],
    }
    if (name === 'long') d.sources.push(reading('Appendix', 'Offset unchanged. '.repeat(1600)))
  }
  let plan = routePlan(d.question, d.sources)
  if (['original', 'correction'].includes(name)) plan.method = 'research'
  if (['table', 'uncertain', 'long'].includes(name))
    plan = { ...plan, method: 'table', group: 1, value: 2 }
  return {
    name,
    mode,
    body: {
      question: d.question,
      sources: d.sources,
      plan: withDirection(plan, mode, true),
      retention: 'inactive-90d', consent: true,
      ticket: crypto.randomUUID(),
    },
  }
}
function score(name, pkg) {
  const a = pkg.record.steps.at(-1).artifact
  if (name === 'pottery')
    return (
      a.result.predictions
        .filter((x) => x.stage === 'confirmation')
        .map((x) => x.prediction)
        .join() === '4,2,8'
    )
  if (name === 'shield') return a.result.weak.join() === 'A8' && a.result.branch === 'median'
  if (name === 'kelp') return a.reversed && a.matched.map((x) => x.delta).join() === '-2,-2,-2'
  if (name === 'original' || name === 'correction')
    return (
      pkg.story.analysis.current.percent === (name === 'original' ? 20 : -4) &&
      (name === 'original' || pkg.story.analysis.missed.map((x) => x.id).join() === '2,7')
    )
  if (name === 'uncertain')
    return !pkg.record.steps[0].artifact.groups && pkg.record.steps.length === 1
  const groups = pkg.record.steps[0].artifact.groups
  return groups.map((x) => x.mean).join() === '89,90' && groups.every((x) => x.points.length === 90)
}
const metric = (key) => read('/sys/fs/cgroup/' + key, 'utf8').trim()
const usage = () => ({
  cpu: +metric('cpu.stat').match(/usage_usec (\d+)/)[1],
  memory: +metric('memory.current'),
  io: metric('io.stat')
    .split('\n')
    .reduce((n, line) => n + Number(line.match(/wbytes=(\d+)/)?.[1] || 0), 0),
})
async function api(path, body, cookie = '') {
  const r = await fetch(origin + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { origin, cookie, 'X-OpenExplora': '1' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
  })
  return {
    status: r.status,
    data: await r.json(),
    cookie: r.headers.get('set-cookie')?.split(';')[0],
  }
}
for (let n = 0; n < 50; n++) {
  if (await api('info').catch(() => false)) break
  await sleep(150)
}
const before = usage(),
  start = Date.now(),
  reads = [],
  samples = []
const now = () => Date.now() - start
const tasks = Array.from({ length: +COUNT }, (_, i) => input(i))
async function send({ name, mode, body }, i) {
  const r = { name, mode, planned: i * +GAP }
  await sleep(Math.max(0, r.planned - now()))
  try {
    const { cookie } = await api('info')
    const t = now(),
      a = await api('run', body, cookie)
    r.arrival = t
    r.ack = now() - t
    r.status = a.status
    if (a.status !== 200) {
      r.error = a.data.error
      return r
    }
    const id = a.data.id
    assert.equal((await api('run', body, cookie)).data.id, id)
    for (;;) {
      const {
        data: { pkg },
      } = await api('runs/' + id)
      r.first ??= now() - t
      if (['failed', 'stopped', 'complete'].includes(pkg.record.status)) {
        r.terminal = pkg.record.status
        r.ms = now() - t
        r.wait = pkg.record.waitMs
        if (r.terminal === 'complete') {
          const tv = performance.now()
          r.verified = verify(pkg).verified
          r.verifyMs = +(performance.now() - tv).toFixed(2)
          r.export = Boolean(documents(pkg)['finding.md'])
          r.correct = Boolean(score(name, pkg) && r.export && r.verified)
          r.abstention = name === 'uncertain' && r.correct
        }
        return r
      }
      if (now() - t > 70000) throw Error('expired')
      await sleep(180)
    }
  } catch (e) {
    r.error = String(e.message).slice(0, 100)
    return r
  }
}
const timer = setInterval(async () => {
  const t = now()
  samples.push([t, usage().memory])
  try {
    await api('runs')
    reads.push(now() - t)
  } catch {
    reads.push(-1)
  }
}, 1000)
const results = await Promise.all(tasks.map(send))
await sleep(Math.max(0, +WINDOW - now()))
clearInterval(timer)
const elapsed = now(),
  after = usage(),
  db = new DatabaseSync(process.env.OE_DATA + '/public/archive.sqlite', { readOnly: true })
const counts = db
  .prepare('select outcome,count(*) n,sum(ms) ms from attempts group by outcome')
  .all()
const correct = results.filter((r) => r.correct && !r.abstention).length
const abstain = results.filter((r) => r.abstention).length
const plan = db
  .prepare(
    "EXPLAIN QUERY PLAN SELECT id FROM runs WHERE json_extract(record,'$.status')='queued' ORDER BY updated LIMIT 1",
  )
  .all()
console.log(
  JSON.stringify({
    start,
    elapsed,
    results,
    correct,
    abstain,
    perMinute: (correct * 60000) / elapsed,
    reads,
    counts,
    before,
    after,
    samples,
    peak: +metric('memory.peak'),
    events: metric('memory.events'),
    plan,
    engine: await fetch(origin + '/readyz')
      .then((r) => r.json())
      .catch(() => null),
  }),
)
