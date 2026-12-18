import { evaluate, kernel } from '../engine/kernel.mjs'
import { checkLevel } from '../engine/check.mjs'
import { search, firstFit, partition, multisets } from '../engine/packing.mjs'
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { queue } from '../engine/queue.mjs'
import { tmpdir, cpus, totalmem } from 'node:os'
import { join } from 'node:path'
import { samples, infer } from '../web/plans.js'
import { verify, pack } from '../engine/record.mjs'
import assert from 'node:assert/strict'
const plan = infer(samples[0].question, [])
const sample = { ...samples[0], plan }
const report = {
  device: cpus()[0].model,
  ram: totalmem(),
  node: process.version,
  kernel,
  date: new Date().toISOString(),
}
async function bench(f, n = 20) {
  const ms = []
  for (let i = 0; i <= n; i++) {
    const start = performance.now()
    await f()
    if (i > 0) ms.push(performance.now() - start)
  }
  ms.sort((a, b) => a - b)
  return { n, medianMs: ms[Math.floor(n / 2)], p95Ms: ms[Math.ceil(0.95 * n) - 1] }
}
if (kernel) {
  report.nativeSearch = await bench(() => evaluate(plan, 6, 0))
  report.nativeEval = await bench(() => evaluate(plan, 6, 1))
}
report.jsSearch = await bench(() => search(plan, 6))
const ref = search(plan, 6)
report.jsEval = await bench(() => checkLevel(plan, ref))
const path = mkdtempSync(join(tmpdir(), 'explora-')),
  db = queue(path, 'bench')
report.durableRun = await bench(async () => {
  const { id } = db.create(sample)
  for (let i = 0; i < 7; i++) await db.tick()
  assert.equal(db.get(id).status, 'complete')
})
const task = db.create({ ...sample, plan: { ...plan, method: 'retrieval' } })
for (let i = 0; i < 4; i++) await db.tick()
report.retrieval = db.get(task.id).steps.at(-1)
verify(pack(db.get(task.id)))
db.close()
rmSync(path, { recursive: true })
report.holdout = []
for (const [c, k] of [
  [7, 10],
  [8, 10],
  [9, 10],
  [11, 10],
  [12, 10],
  [10, 2],
  [8, 3],
]) {
  const all = Array.from({ length: 6 }, (_, i) => [...multisets(i + 1, c)]).flat()
  const results = all.map((w) => firstFit(w, c, k).length > partition(w, c, k).length)
  const hit = results.indexOf(true)
  const budget = Math.min(100, results.length)
  const fixed = results.slice(0, budget).some(Boolean)
  let wins = 0
  for (let seed = 1; seed <= 100; seed++) {
    const ids = new Set()
    let state = seed
    while (ids.size < budget) {
      state = (state * 16807) % 2147483647
      ids.add(Math.floor((state / 2147483647) * results.length))
    }
    if ([...ids].some((i) => results[i])) wins++
  }
  report.holdout.push({
    capacity: c,
    limit: k,
    space: results.length,
    firstFailureSize: hit < 0 ? null : all[hit].length,
    adaptiveCases: hit < 0 ? results.length : all.filter((w) => w.length <= all[hit].length).length,
    feedbackOffCases: results.length,
    budget,
    fixedHit: fixed,
    randomHitRate: wins / 100,
  })
}
writeFileSync('docs/measurements.json', JSON.stringify(report, null, 2))
console.log({ ...report, retrieval: report.retrieval.observation, holdout: report.holdout.length })
