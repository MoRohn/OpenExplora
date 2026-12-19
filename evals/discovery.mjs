// Evaluator-only constants. No module in engine/ or web/ imports this file.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, cpus, totalmem } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { queue, worker } from '../engine/queue.mjs'
import { hash, pack, verify } from '../engine/record.mjs'
import { cadence, discrepancy } from '../web/discovery-fixtures.js'
import { infer } from '../web/plans.js'

const dir = mkdtempSync(join(tmpdir(), 'discovery-eval-'))
const report = {
  date: new Date().toISOString(),
  device: cpus()[0].model,
  ram: totalmem(),
  node: process.version,
  seconds: 60,
  model: null,
  workerHeapMiB: 96,
  studies: [],
  controls: [],
}
// Forward simulation from each event start, using a constructed set of reads.
// No residue-based detection criterion in this independent oracle.
function enumerate(n, reads) {
  let best = -1,
    ties = 0,
    count = 0
  const slots = n * reads
  for (let code = 0; code < n ** (n - 1); code++) {
    const times = Array.from({ length: n }, (_, m) => {
      const offset = m ? Math.floor(code / n ** (m - 1)) % n : 0
      return new Set(Array.from({ length: reads }, (_, k) => offset + n * k))
    })
    const values = [-1, 0, 1].map((d) => {
      let covered = 0,
        hits = 0
      for (let start = 0; start < slots; start++) {
        let seen = false
        for (let m = 0; m < n; m++)
          if (times[m].has((start + m * d + slots) % slots)) {
            seen = true
            hits++
          }
        covered += Number(seen)
      }
      assert.equal(hits, slots)
      return covered
    })
    const floor = Math.min(...values)
    if (floor > best) {
      best = floor
      ties = 1
    } else if (floor === best) ties++
    count++
  }
  return { best, ties, count }
}
async function run(fixture, condition, options = {}) {
  const folder = mkdtempSync(join(dir, 'arm-')),
    db = queue(folder, 'eval')
  try {
    const input = {
      ...fixture,
      plan: {
        ...infer(fixture.question, fixture.sources),
        ...(condition === 'research' ? { method: 'research' } : { match: condition }),
        ...options,
      },
    }
    const { id } = db.create(input)
    for (let i = 0; i < 8 && db.get(id).status === 'queued'; i++) await db.tick()
    const r = db.get(id)
    assert.equal(r.status, 'complete', r.reason)
    const pkg = pack(r)
    const t = performance.now()
    verify(pkg)
    const verifyMs = Math.round(performance.now() - t)
    const p = r.steps[1].artifact.protocol
    const claims = p ? [p.claim, r.steps[4]?.artifact.protocol?.claim].filter(Boolean) : []
    const supported =
      Number(r.steps[2]?.artifact.pass === true || r.steps[2]?.artifact.verdicts?.[0] === true) +
      Number(r.steps.at(-1).artifact.confirmed === true)
    const ms = r.steps.reduce((s, x) => s + x.usage.wallMs, 0)
    const metrics = {
      condition,
      sourceHashes: r.sources.map((x) => x.sha256),
      study: fixture.subject,
      title: pkg.story.title,
      claims,
      supported,
      ms,
      verifyMs,
      msPerSupport: supported ? ms / supported : null,
      peakWorkerKiB: Math.max(...r.steps.map((x) => x.usage.peakKiB)),
      pair: p?.link.pair || [],
      contributes: p?.contributes || false,
      tests: p?.tests.length || 0,
      steps: r.steps.length,
    }
    return { metrics, pkg }
  } finally {
    db.close()
  }
}
try {
  for (const fixture of [cadence, discrepancy]) {
    const arms = []
    for (const condition of ['research', 'off', 'shuffle', 'full', 'wide']) {
      const { metrics, pkg } = await run(fixture, condition)
      arms.push(metrics)
      if (condition === 'research') assert.equal(metrics.claims.length, 0)
      if (['shuffle', 'off', 'wide'].includes(condition)) assert.equal(metrics.pair.length, 0)
      if (condition === 'full' && fixture === discrepancy) {
        report.transfer = await worker('qualify', pkg.record)
        assert(report.transfer.accepted)
        assert.equal(metrics.supported, 2)
      }
      if (condition === 'full' && fixture === cadence) {
        assert.deepEqual(
          pkg.story.schedules.map((x) => x.scores),
          [
            [60, 10, 60],
            [30, 60, 10],
            [50, 50, 50],
          ],
        )
        assert.deepEqual(pkg.story.schedules.at(-1).offsets, [0, 0, 2, 4, 1, 3])
        assert(!metrics.contributes)
      }
    }
    assert(
      arms.every(
        (x) => hash(JSON.stringify(x.sourceHashes)) === hash(JSON.stringify(arms[0].sourceHashes)),
      ),
    )
    assert.deepEqual(arms[1].claims, arms[2].claims)
    assert.deepEqual(arms[3].claims, arms[4].claims)
    report.studies.push(...arms)
  }
  for (const [n, reads] of [
    [3, 5],
    [4, 9],
    [5, 7],
    [6, 10],
  ]) {
    const fixture = structuredClone(cadence)
    fixture.question = 'Which shifts expose a repeated pulse on a discrete clock?'
    fixture.sources[0].text = fixture.sources[0].text.replace('6 × 10', n + ' × ' + reads)
    fixture.sources[2].text =
      n === 3
        ? 'The rotor stands still under synchronized light.'
        : 'The wheel never appears stationary under an irregular strobe.'
    const { pkg, metrics } = await run(fixture, 'full')
    const oracle = enumerate(n, reads),
      s = pkg.record.steps[3].artifact
    assert.equal(metrics.pair.length, n === 3 ? 2 : 0)
    assert.deepEqual({ best: s.best.worst, count: s.count, ties: s.ties }, oracle)
    assert.equal(metrics.supported, 1)
    if (n === 6) assert.deepEqual(oracle, { best: 50, count: 7776, ties: 96 })
    report.controls.push({ n, reads, oracle, metrics })
  }
  // A stronger within-domain comparator gets the very same partition menu, with no distant source.
  // Count a unique contribution only if a candidate cannot be recovered this way.
  const packing = report.studies.filter((x) => x.study === discrepancy.subject)
  report.claims = [...new Set(report.studies.flatMap((x) => x.claims))]
  report.ablations = {
    expandedDirectMatchesFull:
      JSON.stringify(packing[3].claims) === JSON.stringify(packing[4].claims),
    directMatchesShuffle: JSON.stringify(packing[1].claims) === JSON.stringify(packing[2].claims),
    timingMisses: report.controls.filter((x) => !x.metrics.supported).length,
    timingNullMatches: report.controls.filter((x) => x.n !== 3 && x.metrics.pair.length).length,
  }
  writeFileSync('docs/discovery-results.json', JSON.stringify(report, null, 2) + '\n')
  console.table(
    report.studies.map(({ condition, study, ms, verifyMs, peakWorkerKiB, tests, supported }) => ({
      condition,
      study,
      ms,
      verifyMs,
      peakWorkerKiB,
      tests,
      supported,
    })),
  )
  console.log(report.ablations)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
