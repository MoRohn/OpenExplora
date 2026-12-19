// Report isolated operation times. No fixtures, results or profiles reused.
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { queue } from '../../engine/queue.mjs'
import { pack, verify } from '../../engine/record.mjs'
import { routePlan } from '../../web/guide.js'
import { documents } from '../../web/outputs.js'
import { studyPanel } from '../../web/exhibit.js'
import { register } from './flow.mjs'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'oe-response-')),
  q = queue(dir, 'bench')
const file = join(dir, 'archive.sqlite'),
  db = new DatabaseSync(file)
const stats = (xs) => {
  const sorted = xs.slice().sort((a, b) => a - b)
  return {
    n: xs.length,
    median: sorted[Math.floor(xs.length / 2)],
    p95: sorted[Math.ceil(0.95 * xs.length) - 1],
    peak: sorted.at(-1),
  }
}
function measure(fn, n = 40) {
  return stats(
    Array.from({ length: n }, () => {
      const t = performance.now()
      fn()
      return performance.now() - t
    }),
  )
}
const start = performance.now()
let counter = 0
function create() {
  const { question, sources } = register(90, 385)
  sources[0].label = 'Calibration ' + counter++
  const plan = {
    ...routePlan(question, sources),
    study: 'research/1',
    brief: true,
    method: 'research',
    mode: 'once',
  }
  return q.create({ question, sources, plan }).id
}
const drain = async () => {
  while (await q.tick()) {}
}
try {
  const root = create()
  const intakeMs = performance.now() - start
  await drain()
  const coldMs = performance.now() - start
  const r = q.get(root),
    pkg = pack(r)
  assert.equal(r.study.claims[0].value, -50)
  const queryPlan = db
    .prepare('EXPLAIN QUERY PLAN SELECT * FROM research_nodes WHERE run=? AND type=?')
    .all(root, 'claim')
    .map((x) => x.detail)
  const graph = measure(() => q.graph.inspect(root)),
    verification = measure(() => verify(pkg))
  const exports = measure(() => documents(pkg)),
    html = measure(() => studyPanel(r))
  const batches = []
  for (const busy of [false, true, true, false, false, true]) {
    const id = busy ? create() : null
    const pending = busy ? drain() : null
    const observations = []
    for (let i = 0; i < 80; i++) {
      const t = performance.now()
      await sleep(1)
      q.graph.inspect(root)
      observations.push(performance.now() - t)
    }
    await pending
    if (id) assert.equal(q.get(id).status, 'complete')
    batches.push({ busy, ...stats(observations) })
  }
  const baseline = stats(batches.filter((x) => !x.busy).map((x) => x.p95)).median
  const loaded = stats(batches.filter((x) => x.busy).map((x) => x.p95)).median
  const rebuild = measure(() => q.graph.rebuild(), 10)
  console.log(
    JSON.stringify(
      {
        method:
          '1 ms foreground timer plus graph read during one queued local computation, no model or learner',
        intakeMs,
        coldMs,
        queryPlan,
        graph,
        verification,
        exports,
        html,
        batches,
        baseline,
        loaded,
        ratio: loaded / baseline,
        rebuild,
        peakProcessKiB: process.resourceUsage().maxRSS,
        stepPeakKiB: r.study.budget.peakKiB,
        sqliteBytes: ['', '-wal', '-shm'].map(
          (x) => statSync(file + x, { throwIfNoEntry: false })?.size || 0,
        ),
      },
      null,
      2,
    ),
  )
} finally {
  db.close()
  q.close()
  rmSync(dir, { recursive: true, force: true })
}
