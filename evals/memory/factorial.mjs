import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { queue } from '../../engine/queue.mjs'
import { calculate, discover } from '../../engine/research.mjs'
import { infer } from '../../web/plans.js'
import { transfer, reading } from '../../web/research-fixtures.js'
const out = process.argv[2],
  dir = mkdtempSync(join(tmpdir(), 'oe-prefix-'))
const seeds = JSON.parse(readFileSync('evals/memory/protocol.json')).seeds
let q = queue(dir, 'trial')
const enter = async (sources) => {
  const question = 'Preserve this material for review.'
  const r = q.create({
    question,
    sources,
    plan: { ...infer(question, sources), method: 'evidence' },
  })
  while (await q.tick()) {}
  return r.id
}
const report = { trials: [] },
  question = transfer.question
try {
  const sources = transfer.sources.slice(1, 6)
  const original = await enter(sources)
  const first = q.search(question)
  q.search(question)
  q.retrieval.request(first.key)
  const start = performance.now(),
    task = q.retrieval.pending()
  const artifact = JSON.parse(
    execFileSync(
      join(process.env.OE_MUSE_HOME, 'env/bin/python'),
      ['-B', 'learning/cartridge.py'],
      { input: JSON.stringify(task.data), timeout: 15000 },
    ),
  )
  assert.ok(q.retrieval.commit(task, artifact))
  assert.ok(q.search(question, { trial: true }).search.prefix)
  report.buildMs = performance.now() - start
  await enter([reading('older', 'Lark station device Z34 for historical observations.')])
  const queries = [
    question,
    'How did throughput change at Lark pumping station?',
    'Did Lark throughput increase after replacement?',
  ]
  for (const seed of seeds)
    for (const qn of queries) {
      const variants = [
        ['greedy', false],
        ['greedy', true],
        ['uct', false],
        ['uct', true],
        ['beam', false],
        ['random', false],
      ]
      if ((seed + queries.indexOf(qn)) % 2) variants.reverse()
      for (const [strategy, trial] of variants) {
        const start = performance.now(),
          s = q.search(qn, { strategy, seed, trial, raw: !trial })
        const docs = s.items.map((x) => x.source)
        const trace = discover(qn, docs, { learn: true }),
          answer = calculate(docs, trace)
        const success =
          !s.blocked &&
          answer.current?.percent === 33.33333 &&
          sources.every((x) => trace.selected.some((i) => docs[i].text === x.text))
        report.trials.push({
          seed,
          query: queries.indexOf(qn),
          strategy,
          trial,
          consulted: !!s.search.prefix,
          success,
          rollouts: s.search.rollouts,
          ms: performance.now() - start,
        })
        assert.equal(trial, !!s.search.prefix)
      }
    }
  const db = new DatabaseSync(join(dir, 'archive.sqlite'))
  const old = db.prepare('SELECT * FROM memory_builds').get()
  db.prepare("UPDATE memory_builds SET artifact='{}'").run()
  report.damagedBypassed = !q.search(question, { trial: true }).search.prefix
  const amend = reading(
    'amendment',
    'Q26 A1 row 2 marked 0 is missing telemetry. Replaces edition 1 for these rows. Edition 2.',
    'Correction',
  )
  await enter([amend])
  db.prepare('INSERT OR REPLACE INTO memory_builds VALUES(?,?,?,?,?,?,?)').run(
    ...Object.values(old),
  )
  db.close()
  q.close()
  q = queue(dir, 'trial')
  const after = q.search(question, { trial: true })
  report.restoredObsoleteBypassed = !after.search.prefix
  const docs = after.items.map((x) => x.source)
  report.changed = calculate(docs, discover(question, docs, { learn: true })).current?.percent
  assert.equal(report.changed, 0)
  assert.ok(report.restoredObsoleteBypassed && report.damagedBypassed)
  q.remove(original, true)
  const empty = q.search(question, { trial: true })
  report.withdrawal = empty.items.every((x) => x.run !== original) && !empty.search.prefix
  assert.ok(report.withdrawal)
  const summary = {}
  for (const x of report.trials) {
    const key = x.strategy + (x.trial ? '+prefix' : '')
    const group = (summary[key] ??= { success: 0, ms: [], rollouts: 0 })
    group.success += +x.success
    group.ms.push(x.ms)
    group.rollouts += x.rollouts
  }
  for (const v of Object.values(summary)) {
    v.ms.sort((a, b) => a - b)
    v.p50 = v.ms[4]
    v.p95 = v.ms[8]
    delete v.ms
  }
  report.summary = summary
  console.table(summary)
  writeFileSync(join(out, 'factorial.json'), JSON.stringify(report, null, 2) + '\n')
} finally {
  q.close()
  rmSync(dir, { recursive: true, force: true })
}
