// Constrained V8 heaps. Container limits are separate from these measurements.
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, cpus, totalmem, platform, release } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
import { studySource, studyQuestion } from '../../web/field-desk.js'
import { routePlan } from '../../web/guide.js'
import { verify } from '../../engine/record.mjs'
import { samples, infer, seoulEvidence } from '../../web/plans.js'
const path = mkdtempSync(join(tmpdir(), 'oe-load-'))
const port = 48000 + Math.floor(Math.random() * 1900),
  origin = 'http://127.0.0.1:' + port
const report = {
  environment: [platform(), release(), cpus()[0].model, totalmem() / 2 ** 30, process.version],
  peakKiB: 0,
  ms: [],
  completed: 0,
  failures: 0,
}
const start = performance.now()
const child = spawn(process.execPath, ['--max-old-space-size=128', 'server.mjs', '--public'], {
  env: { PORT: String(port), OE_DATA: path, HOME: path },
})
const done = once(child, 'exit')
const bytes = () =>
  Number(execFileSync('du', ['-sk', path], { encoding: 'utf8' }).split(/\s/)[0]) * 1024
const swap = () =>
  process.platform === 'darwin'
    ? execFileSync('/usr/sbin/sysctl', ['-n', 'vm.swapusage'], { encoding: 'utf8' }).trim()
    : null
const sample = setInterval(() => {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss='], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((row) => row.trim().split(/\s+/).map(Number))
  const rss = rows
    .filter(([id, parent]) => id === child.pid || parent === child.pid)
    .reduce((s, x) => s + x[2], 0)
  report.peakKiB = Math.max(rss, report.peakKiB)
}, 100)
const job = (i) => {
  const sources = [studySource(['2018-04', '2018-05', '2018-10'][i % 3])]
  return {
    question: studyQuestion,
    sources,
    plan: {
      ...routePlan(studyQuestion, sources),
      city: seoulEvidence,
      window: ['all', 'morning', 'evening'][Math.floor(i / 3) % 3],
    },
    retention: 'inactive-90d', consent: true,
    ticket: randomUUID(),
  }
}
async function admit(body) {
  const info = await fetch(origin + '/api/info')
  const cookie = info.headers.get('set-cookie').split(';')[0]
  await info.json()
  const t = performance.now()
  const r = await fetch(origin + '/api/run', {
    headers: { origin, cookie, 'X-OpenExplora': '1' },
    method: 'POST',
    body: JSON.stringify(body),
  })
  return { ...(await r.json()), status: r.status, t }
}
async function finish({ id, t }) {
  assert.ok(id)
  for (let i = 0; i < 300; i++) {
    const { pkg } = await (await fetch(origin + '/api/runs/' + id)).json()
    if (pkg.record.status === 'complete') {
      const elapsed = Math.round(performance.now() - t)
      verify(pkg)
      report.completed++
      return elapsed
    }
    if (!['queued', 'waiting'].includes(pkg.record.status)) {
      report.failures++
      throw Error(pkg.record.status)
    }
    await sleep(20)
  }
  throw Error('Deadline missed')
}
try {
  await once(child.stdout, 'data')
  report.startMs = Math.round(performance.now() - start)
  report.swapBefore = swap()
  const baseline = bytes()
  report.cold = await finish(await admit(job(0)))
  const sequential = performance.now()
  for (let i = 1; i < 7; i++) report.ms.push(await finish(await admit(job(i))))
  report.warmPerHour = Math.round((3600000 * 6) / (performance.now() - sequential))
  const sorted = [...report.ms].sort((a, b) => a - b)
  report.p50 = sorted[2]
  report.p95 = sorted.at(-1)
  report.legacy = await finish(
    await admit({ ...samples[0], plan: infer(samples[0].question, []), retention: 'inactive-90d', consent: true }),
  )
  const burst = await Promise.all(Array.from({ length: 16 }, (_, i) => admit(job(i))))
  report.busy = burst.filter((x) => x.status === 503).length
  report.burstMs = await Promise.all(burst.filter((x) => x.id).map(finish))
  report.swapAfter = swap()
  report.growthBytes = bytes() - baseline
  assert.equal(report.busy, 12)
  assert.equal((await admit(job(0))).status, 503)
  assert.equal(report.completed, 12)
  assert.ok(report.p95 < 3000 && Math.max(...report.burstMs) < 60000)
  assert.equal((await admit({ ...job(0), large: 'x'.repeat(262144) })).status, 400)
  report.pass = true
} finally {
  clearInterval(sample)
  child.kill()
  await done
  writeFileSync(process.argv[2], JSON.stringify(report, null, 2) + '\n')
  rmSync(path, { recursive: true, force: true })
  console.log(report)
}
