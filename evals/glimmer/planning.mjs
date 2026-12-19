// Measure the optional archive controls in fresh processes, away from Glimmer.
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync, spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { queue } from '../../engine/queue.mjs'
import { calculate, discover } from '../../engine/research.mjs'
import { infer } from '../../web/plans.js'
import { transfer, reading } from '../../web/research-fixtures.js'

const seeds = JSON.parse(readFileSync('evals/memory/protocol.json')).seeds
const [, , strategy, variant, n] = process.argv
if (!strategy) {
  const arms = [
    ['greedy', 'raw'],
    ['uct', 'raw'],
    ['greedy', 'prefix'],
    ['uct', 'prefix'],
  ]
  const rows = []
  for (const seed of seeds) {
    for (const [planner, mode] of arms) {
      const data = execFileSync(
        process.execPath,
        [fileURLToPath(import.meta.url), planner, mode, String(seed)],
        { encoding: 'utf8' },
      )
      rows.push(JSON.parse(data))
    }
    arms.reverse()
  }
  console.log(JSON.stringify(rows, null, 2))
} else {
  const dir = mkdtempSync(join(tmpdir(), 'oe-archive-'))
  const q = queue(dir, 'trial')
  const trial = variant === 'prefix'
  const seed = Number(n)
  try {
    const sources = transfer.sources.slice(1, 6)
    const question = 'Preserve this material for review.'
    q.create({ question, sources, plan: { ...infer(question, sources), method: 'evidence' } })
    while (await q.tick()) {}
    const key = q.search(transfer.question).key
    q.search(transfer.question)
    let build
    if (trial) {
      q.retrieval.request(key)
      const task = q.retrieval.pending()
      const child = spawnSync(
        '/usr/bin/time',
        ['-l', join(process.env.OE_MUSE_HOME, 'env/bin/python'), '-B', 'learning/cartridge.py'],
        { input: JSON.stringify(task.data), encoding: 'utf8', timeout: 15000 },
      )
      assert.equal(child.status, 0)
      const rss = Number(child.stderr.match(/(\d+)\s+maximum resident set size/)[1])
      assert.ok(q.retrieval.commit(task, JSON.parse(child.stdout)))
      build = { peakRSSBytes: rss, serializedBytes: Buffer.byteLength(child.stdout) }
    }
    const rivals = [reading('older', 'Lark station device Z34 for historical observations.')]
    q.create({
      question,
      sources: rivals,
      plan: { ...infer(question, rivals), method: 'evidence' },
    })
    while (await q.tick()) {}
    const before = process.resourceUsage().maxRSS
    const t = performance.now()
    const s = q.search(transfer.question, { strategy, seed, trial, raw: !trial })
    const docs = s.items.map((x) => x.source)
    const trace = discover(transfer.question, docs, { learn: true })
    const answer = calculate(docs, trace)
    assert.equal(!!s.search.prefix, trial)
    assert.ok(
      strategy === 'uct'
        ? s.search.rollouts > 0 && s.search.rollouts <= 96
        : s.search.rollouts === 0,
    )
    assert.equal(answer.current?.percent, 33.33333)
    assert.ok(sources.every((x) => trace.selected.some((i) => docs[i].text === x.text)))
    console.log(
      JSON.stringify({
        strategy,
        variant,
        seed,
        build,
        ms: performance.now() - t,
        rollouts: s.search.rollouts,
        beforePeakKiB: before,
        afterPeakKiB: process.resourceUsage().maxRSS,
      }),
    )
  } finally {
    q.close()
    rmSync(dir, { recursive: true, force: true })
  }
}
