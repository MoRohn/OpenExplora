import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { hash, requireThat } from './record.mjs'
import { firstFit, partition } from './packing.mjs'
const execute = promisify(execFile)
const path = resolve(process.env.OE_KERNEL || '.work/oe-kernel')
export const kernel = existsSync(path)
  ? { id: hash(readFileSync(path)), name: 'openexplora-kernel/1' }
  : null
export async function evaluate(plan, size, mode = 0) {
  const { capacity, limit, weights } = plan
  const arg = [mode, capacity, limit, size, ...weights]
    .map((n) => String.fromCharCode(n + 65))
    .join('')
  const { stdout } = await execute(path, [arg], { env: {}, timeout: 8000, maxBuffer: 1e6 })
  const lines = stdout.trim().split('\n')
  const [cases, hits] = lines.pop().split(' ').map(Number)
  let expected = 1
  if (!weights.length)
    for (let i = 1; i <= size; i++) expected = (expected * (capacity + i - 1)) / i
  requireThat(
    cases === expected && lines.length === (weights.length ? 1 : hits),
    'Invalid kernel totals',
  )
  const failures = []
  let sample
  for (const line of lines) {
    const [code, b, o] = line.split(' ').map(Number),
      list = code
        .toString(16)
        .split('')
        .map((v) => parseInt(v, 16))
    requireThat(
      list.length === size &&
        list.every((w, i) => w > 0 && w <= capacity && (!i || w <= list[i - 1])),
    )
    const baseline = firstFit(list, capacity, limit),
      optimal = partition(list, capacity, limit)
    requireThat(b === baseline.length && o === optimal.length, 'Kernel certificate differs')
    sample = { list, baseline, optimal }
    if (b > o) failures.push(sample)
  }
  requireThat(failures.length === hits)
  return { size, cases, failures, witness: failures[0] ?? (weights.length ? sample : null) }
}
export async function accelerated(r) {
  const levels = r.steps.map((s) => s.artifact),
    p = r.plan
  const last = levels.at(-1)
  if (last && (p.weights.length || last.failures.length || levels.length >= p.max)) {
    for (const level of levels) {
      const actual = await evaluate(p, level.size, 1)
      requireThat(
        JSON.stringify(actual) === JSON.stringify(level),
        'Independent kernel rejected search',
      )
    }
    return null // Also run the separate JS checker before reporting a finding.
  }
  return evaluate(p, p.weights.length || levels.length + 1)
}
