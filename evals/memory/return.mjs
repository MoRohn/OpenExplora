// Charge both arms for index construction, a fresh archive open, five worker
// steps, export, independent replay and shutdown. Alternate which arm goes first.
import { queue, worker } from '../../engine/queue.mjs'
import { pack } from '../../engine/record.mjs'
import { initial, reading } from '../../web/research-fixtures.js'
import { infer } from '../../web/plans.js'
import { mkdtempSync, writeFileSync, statSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'oe-revisit-'))
const out = process.argv[2],
  question = initial.question
const rows = []
let q = queue(dir, 'revisit')
function close() {
  q.close()
  q = null
}
async function visit(raw) {
  const t = performance.now()
  q = queue(dir, 'revisit')
  const p = q.search(question, { raw }),
    sources = p.items.map((i) => i.source)
  const r = q.create(
    { question, sources, plan: { ...infer(question, sources), method: 'research', lesson: true } },
    '',
    null,
    null,
    p,
  )
  while (await q.tick()) {}
  const pkg = pack(q.get(r.id))
  assert.equal(pkg.story.analysis.current.percent, 20)
  const receipt = await worker('verify', pkg)
  assert.equal(receipt.verified, 5)
  close()
  return { hit: p.hit, search: p.ms, ms: performance.now() - t }
}
function summary(rows) {
  const ms = rows.map((row) => row.ms).sort((a, b) => a - b)
  const total = ms.reduce((a, b) => a + b, 0)
  return {
    p50: ms[Math.ceil(ms.length * 0.5) - 1],
    p95: ms[Math.ceil(ms.length * 0.95) - 1],
    total,
    perHour: (ms.length * 36e5) / total,
  }
}
try {
  q.rebuildMemory(true)
  const corpus = [
    ...initial.sources,
    ...Array.from({ length: 42 }, (_, i) =>
      reading(
        'Survey',
        Array.from(
          { length: 170 },
          (_, j) =>
            'Inventory ' +
            i +
            ' batch ' +
            j +
            ' tracks rail insulation testing and mechanical seals in the depot. Inspect the mounting angle under steady preload.',
        ).join('\n'),
      ),
    ),
  ]
  for (let i = 0; i < corpus.length; i += 5) {
    const sources = corpus.slice(i, i + 5),
      title = 'Preserve this observation.'
    q.create({ question: title, sources, plan: { ...infer(title, sources), method: 'evidence' } })
    while (await q.tick()) {}
  }
  close()
  const bytes = () => statSync(join(dir, 'archive.sqlite')).size
  const before = bytes(),
    start = performance.now()
  q = queue(dir, 'revisit')
  q.rebuildMemory()
  while (q.seedMemory()) {}
  close()
  const indexMs = performance.now() - start,
    indexBytes = bytes() - before
  for (let i = 0; i < 12; i++) {
    const pair = {}
    for (const name of i % 2 ? ['cache', 'raw'] : ['raw', 'cache']) {
      pair[name] = await visit(name === 'raw')
      assert.equal(pair[name].hit, i > 0 && name === 'cache')
    }
    rows.push(pair)
  }
  const raw = summary(rows.map((r) => r.raw)),
    cached = summary(rows.map((r) => r.cache))
  const result = {
    indexMs,
    indexBytes,
    raw,
    cached,
    withIndexMs: [raw.total + indexMs, cached.total + indexMs],
    wins: rows.filter((x) => x.cache.ms < x.raw.ms).length,
    rows,
  }
  console.log(JSON.stringify({ ...result, rows: undefined }))
  writeFileSync(join(out, 'return.json'), JSON.stringify(result, null, 2) + '\n')
} finally {
  q?.close()
  rmSync(dir, { recursive: true, force: true })
}
