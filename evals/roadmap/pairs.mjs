// Same two-period contract, held-out identifiers and independent arithmetic.
// Each pair changes only one governing fact or a nuisance. No learned scores.
import { queue } from '../../engine/queue.mjs'
import { input, old, amendment } from './history.mjs'
import { decide, parseRegister } from '../../engine/register.mjs'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir, cpus, totalmem, release } from 'node:os'
import { execFileSync } from 'node:child_process'
import { pack, verify } from '../../engine/record.mjs'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'oe-history-'))
const open = () => queue(dir, 'paired', false, { pressure: () => '' })
let db = open()
const start = performance.now()
const bytes = () =>
  ['', '-wal', '-shm'].reduce(
    (s, x) => s + (statSync(join(dir, 'archive.sqlite' + x), { throwIfNoEntry: false })?.size || 0),
    0,
  )
const swap = () =>
  process.platform === 'darwin'
    ? execFileSync('sysctl', ['-n', 'vm.swapusage'], { encoding: 'utf8' }).match(
        /used =\s+([\d.]+)M/,
      )?.[1]
    : null
const before = bytes(),
  swapBefore = swap()
const outcomes = []
try {
  for (const [f, unit] of ['kWh', 'm³', 'minutes', 'kg', 'litres', 'counts'].entries()) {
    for (const [j, variant] of [
      'retroactive',
      'missing',
      'future',
      'neighbor',
      'copy',
      'conflict',
    ].entries()) {
      const code = 'V' + (9000 + 100 * f + j)
      const q = 'How did the mean change in ' + code + '?'
      const a = 2 * (f + 1),
        b = f + j + 2
      const table =
        'Register,As of,Period,Row,' +
        unit +
        ',Status\n' +
        [
          [1, 1, a, 'final'],
          [1, 2, 0, 'provisional'],
          [2, 1, b, 'final'],
          [2, 2, b, 'final'],
        ]
          .map((row) => [code, '2026-12-15', ...row].join(','))
          .join('\n')
      const rule = old.replace('T43', code)
      const change = amendment.replace('T43', code)
      const result = { code, unit, variant, pair: [] }
      async function admit(texts) {
        const { id } = db.create(input(texts, q))
        while (await db.tick()) {}
        const r = db.get(id)
        assert.equal(r.status, 'complete', r.reason)
        verify(pack(r))
      }
      const score = (aResult, expected) => {
        if (!aResult) return false
        if (expected === null)
          return !!aResult.reason && aResult.result === null && aResult.alternatives.length === 2
        const g = aResult.result?.groups
        return (
          !!g &&
          g[0].count === expected &&
          g[1].count === 2 &&
          g[0].mean === a / expected &&
          g[1].mean === b &&
          aResult.active.length > 0
        )
      }
      function measure(expected) {
        const st = performance.now()
        const x = db.dated({ question: q }).current
        const ms = performance.now() - st
        const lt = performance.now()
        const e = db.knowledge.related(q).flatMap(({ source }, id) => {
          if (source.kind === 'Prior computation') return []
          const row = parseRegister(source.text)
          return row?.scope === code ? [{ ...row, id, digest: source.sha256 }] : []
        })
        const lexical = e.some((r) => r.role === 'measurements') ? decide(e, '2026-12-15') : null
        const lexicalMs = performance.now() - lt
        const supported =
          expected === null ? x.search.proof.length === 0 : x.search.proof.length === 2
        result.pair.push({
          expected,
          ms,
          lexicalMs,
          typed: score(x, expected) && supported,
          lexical: score(lexical, expected),
          stale: x.search.top.filter((t) => x.search.stale.includes(t)).length,
          leaks: x.evidence.filter((v) => v.scope !== code).length,
          reason: x.reason,
        })
      }
      await admit(j === 1 ? [table] : [table, rule])
      measure(j === 1 ? null : 2)
      await admit([
        [
          change,
          rule,
          change.replace('12-14', '12-16'),
          change.replace(code, 'N' + code),
          rule,
          change,
        ][j],
      ])
      if (j === 5) await admit([change.replace('Discard', 'Include')])
      db.close()
      db = open()
      measure([1, 2, 2, 2, 2, null][j])
      outcomes.push(result)
    }
  }
  const all = outcomes.flatMap((x) => x.pair)
  const quantile = (k, p) => all.map((x) => x[k]).sort((a, b) => a - b)[Math.floor(p * all.length)]
  const n = (k) => outcomes.filter((r) => r.pair.every((x) => x[k])).length
  assert.ok(all.every((x) => x.typed && !x.stale && !x.leaks))
  console.log(
    JSON.stringify(
      {
        hardware: { chip: cpus()[0].model, ram: totalmem(), os: release(), node: process.version },
        ms: performance.now() - start,
        deltaBytes: bytes() - before,
        peakKiB: process.resourceUsage().maxRSS,
        swapBefore,
        swapAfter: swap(),
        paired: { typed: n('typed'), lexical: n('lexical'), n: outcomes.length },
        latencies: Object.fromEntries(
          ['ms', 'lexicalMs'].map((k) => [k, [quantile(k, 0.5), quantile(k, 0.95)]]),
        ),
        outcomes,
      },
      null,
      2,
    ),
  )
} finally {
  db.close()
  rmSync(dir, { recursive: true, force: true })
}
