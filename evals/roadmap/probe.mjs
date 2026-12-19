// Equivalent checks reconstructed from the roadmap. The companion file was absent.
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { memory } from '../../engine/learning.mjs'
import { contextFor, validateReading } from '../../engine/context.mjs'
import { continuity } from '../../engine/continuity.mjs'
import { archiveSearch } from '../../engine/archive-search.mjs'
import { writeFileSync } from 'node:fs'
const db = new DatabaseSync(':memory:')
db.exec('CREATE TABLE runs(id TEXT PRIMARY KEY,record TEXT,owner TEXT,updated INTEGER)')
const get = (id) =>
  JSON.parse(db.prepare('SELECT record FROM runs WHERE id=?').get(id)?.record || 'null')
const m = memory(db, get, false)
continuity(db, get, {})
archiveSearch(db, get, null)
let n = 0
function add(text, label) {
  const id = 'row-' + ++n
  const sha256 = createHash('sha256').update(text).digest('hex')
  const r = {
    id,
    status: 'complete',
    visibility: 'local',
    created: new Date().toISOString(),
    plan: { method: 'evidence' },
    question: 'Check',
    sources: [{ text, sha256, label, kind: 'Note', locator: 'page ' + n }],
    steps: [],
  }
  db.prepare('INSERT INTO runs VALUES(?,?,?,?)').run(id, JSON.stringify(r), '', n)
  db.prepare("INSERT INTO coverage VALUES(?,'indexed',?)").run(id, 'stamp')
  m.index(r)
  return id
}
const checks = {}
add('D88 rule Friday', 'new')
const sizes = []
let old = 0
for (const count of [1, 59, 60, 100, 1000]) {
  while (old < count) {
    add('D88 rule Monday', 'old')
    old++
  }
  let hits
  const samples = Array.from({ length: 21 }, () => {
    const t = performance.now()
    hits = m.related('D88')
    return performance.now() - t
  }).sort((a, b) => a - b)
  const ok = hits.length === 2 && new Set(hits.map((x) => x.source.label)).size === 2
  if (count < 1000) checks['copies-' + count] = ok
  sizes.push({
    count,
    ok,
    p50: samples[10],
    p95: samples[19],
    pages: db.prepare('PRAGMA page_count').get().page_count,
  })
}
add('T43 station', 'new')
const terms = Array.from({ length: 22 }, (_, i) => 'word' + String.fromCharCode(97 + i))
for (const i of [21, 22, 0]) {
  const question = terms.toSpliced(i, 0, 'T43').join(' ')
  checks['identifier-' + (i + 1)] = m.related(question).some((x) => x.source.label === 'new')
}
const packets = ['Include', 'Discard'].map((verb) =>
  contextFor(
    {
      question: 'What was the trend?',
      sources: [
        {
          label: 'Guidance',
          locator: 'page',
          text: [
            'Introduction',
            'Preface',
            verb + ' provisional observations.',
            'More notes',
            'Thank you',
            'End',
          ].join('\n'),
        },
      ],
    },
    [0],
  ),
)
checks.include = packets[0].instruction.includes('Include provisional')
checks.discard = packets[1].instruction.includes('Discard provisional')
checks.distinct =
  packets[0].instruction !== packets[1].instruction &&
  packets.every(
    (p) => validateReading({ refs: [0], direction: 'unknown', cause: 'unknown' }, p).refs[0] === 0,
  )
db.close()
console.log(JSON.stringify({ checks, sizes }, null, 2))
if (
  process.argv.includes('--strict') &&
  (!Object.values(checks).every(Boolean) || !sizes.every((x) => x.ok))
)
  process.exitCode = 1
