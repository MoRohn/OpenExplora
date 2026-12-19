import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
const range = (values) => {
  if (!values.length) return null
  if (values.length < 20) return { count: values.length, raw: values }
  values.sort((a, b) => a - b)
  const p = (q) => values[Math.ceil(q * values.length) - 1]
  return { count: values.length, p50: p(0.5), p95: p(0.95), p99: p(0.99) }
}
export function summary(d) {
  const admitted = d.results.filter((x) => x.status === 200)
  const complete = admitted.filter((x) => x.terminal === 'complete')
  const verified = complete.filter((x) => x.correct)
  const abstentions = verified.filter((x) => x.abstention)
  const correct = verified.length - abstentions.length
  const cpu = (d.after.cpu - d.before.cpu) / 1e6
  return {
    offered: d.results.length,
    eligible: d.results.length,
    admitted: admitted.length,
    retryRequests: admitted.length,
    rejected: d.results.filter((x) => x.status === 503).length,
    completed: complete.length,
    verifiedAnswers: correct,
    correctAbstentions: abstentions.length,
    failed: admitted.filter((x) => x.terminal === 'failed').length,
    expired: admitted.filter((x) => x.terminal === 'stopped' || x.error === 'expired').length,
    unaccounted: d.results.filter(
      (x) => (x.status !== 503 && x.status !== 200) || (x.status === 200 && !x.correct),
    ).length,
    verifiedPerMin: (correct * 60000) / d.elapsed,
    elapsed: d.elapsed,
    eligibleSuccess: verified.length / d.results.length,
    peakMiB: d.peak / 1048576,
    cpuSeconds: cpu,
    cpuSecondsPerSupported: cpu / Math.max(1, verified.length),
    writes: d.after.io - d.before.io,
    attempts: d.counts,
    archiveMs: range(d.reads),
    oom: /oom_kill [1-9]/.test(d.events),
    ...Object.fromEntries(
      ['ack', 'first', 'wait', 'ms', 'verifyMs'].map((k) => [
        k,
        range(admitted.map((r) => r[k]).filter(Number.isFinite)),
      ]),
    ),
  }
}
for (const path of process.argv.slice(2))
  console.log(JSON.stringify({ case: basename(path), ...summary(JSON.parse(readFileSync(path))) }))
