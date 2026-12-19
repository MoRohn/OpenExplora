// Run from a checkout containing the reference commit. One isolated store per build.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir, totalmem } from 'node:os'
import { join } from 'node:path'
import {
  brotliCompressSync,
  brotliDecompressSync,
  gzipSync,
  gunzipSync,
  constants,
} from 'node:zlib'
import { samples } from '../web/plans.js'
import assert from 'node:assert/strict'
const old = '1d4392223eaca5809bcccdaf7d2ce9018ed3facc'
const dir = mkdtempSync(join(tmpdir(), 'oe-mission-'))
const home = process.cwd()
const out = {
  reference: old,
  node: process.version,
  cpu: cpus()[0].model,
  ram: totalmem(),
  runs: [],
}
const ask = (question) => ({ question, sources: [] })
const cases = [
  [
    ask(
      'My monitor runs for six minutes with ten readings per minute. How can it catch more brief events without taking more readings?',
    ),
    (r) => r.steps[3]?.artifact.best?.worst === 50,
  ],
  [
    ask('Would a three-item limit save boxes on seven-item orders at 14 and 15 kg?'),
    (r) => r.steps.at(-1).artifact.cost?.fewerBoxes === 0 && !r.problem.required,
  ],
  [
    ask('We must respect a three-item cap per box. What works better for seven-item orders?'),
    (r) => r.steps.at(-1).artifact.cost?.feasibleExact === 16023 && r.problem.required,
  ],
  [samples[5], (r) => r.steps.at(-1).artifact.chosen?.missed === 1],
  [samples[3], (r) => !!r.steps.at(-1).artifact.shared?.length],
  [ask('What caused the unexplained outage?'), () => false],
]
try {
  execFileSync('tar', ['xf', '-', '-C', dir], {
    input: execFileSync('git', ['archive', old, 'engine', 'web'], { maxBuffer: 32000000 }),
  })
  for (const base of [dir, home]) {
    process.chdir(base)
    const { queue } = await import(join(base, 'engine/queue.mjs'))
    const { verify, pack } = await import(join(base, 'engine/record.mjs'))
    const { infer } = await import(join(base, 'web/plans.js'))
    const q = queue(mkdtempSync(join(dir, 'bench-')), 'test', false, { pressure: () => '' })
    async function run(x, mode = 'once') {
      const start = performance.now()
      const { id } = q.create({ ...x, plan: { ...infer(x.question, x.sources), mode } })
      let n = 0
      while (await q.tick()) assert(++n <= 40)
      const r = q.get(id)
      assert.equal(r.status, 'complete', r.reason)
      verify(pack(r))
      return { r, ms: Math.round(performance.now() - start) }
    }
    const results = []
    for (const [x, check] of cases) {
      const { r, ms } = await run(x)
      results.push({
        question: x.question,
        method: r.plan.method,
        outcome: pack(r).story.title,
        checkedAction: !!check(r),
        ms,
        steps: r.steps.length,
        workerMs: r.steps.reduce((n, s) => n + s.usage.wallMs, 0),
        peakStepKiB: Math.max(...r.steps.map((s) => s.usage.peakKiB || 0)),
      })
    }
    out.runs.push({ version: base === dir ? 'before' : 'after', results })
    if (base === home) {
      // A real reversible compression decision using the project's own published records.
      const data = [],
        groups = [],
        sizes = []
      for (const file of ['packing', 'retrieval', 'cadence', 'solar'])
        for (const name of ['record.json', 'index.html']) {
          const source = execFileSync('unzip', ['-p', 'examples/' + file + '.zip', name], {
            maxBuffer: 4000000,
          })
          for (const algorithm of ['Brotli', 'Gzip']) {
            const brotli = algorithm === 'Brotli'
            const bytes = brotli
              ? brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
              : gzipSync(source, { level: 5 })
            assert.deepEqual(brotli ? brotliDecompressSync(bytes) : gunzipSync(bytes), source)
            const key = 'DOC-' + String(1000 + data.length)
            data.push([key, algorithm, bytes.length].join(','))
            groups.push([key, name].join(','))
            sizes.push({ key, file, name, algorithm, bytes: bytes.length })
          }
        }
      const table = (question, lines) => ({
        question,
        sources: [
          {
            label: 'OpenExplora output audit',
            locator: 'Local compression trial',
            kind: 'Table',
            text: lines.join('\n'),
          },
        ],
      })
      const { r } = await run(
        table('Which lossless archive representation uses fewer bytes across our exported files?', [
          'Stream,Codec,Bytes',
          ...data,
        ]),
        'keep',
      )
      await run(
        table('Which file type produced each stream?', ['Stream,Format', ...groups.reverse()]),
      )
      const current = q.get(q.archive.status(r.id).current)
      const pkg = pack(current)
      assert.equal(verify(pkg).assembly.version, 'connection/1')
      assert.equal(pkg.story.type, 'matched')
      out.archive = {
        sizes,
        question: r.question,
        change: pkg.story.turn,
        revision: current.series.number,
        roundTrips: sizes.length,
      }
      writeFileSync(join(home, 'examples/compression.json'), JSON.stringify(pkg, null, 2) + '\n')
    }
    q.close()
  }
  writeFileSync('docs/mission-results.json', JSON.stringify(out, null, 2) + '\n')
  console.log(
    out.runs.map((x) => x.results.map((y) => [y.method, y.checkedAction, y.ms])),
    out.archive.change,
  )
} finally {
  process.chdir(home)
  rmSync(dir, { recursive: true, force: true })
}
