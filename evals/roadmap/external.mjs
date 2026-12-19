// Retrieval only. Isolate each conversation or history in a new in-memory
// database. Gold identifiers are used only after the rankings are complete.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { library, lookupTerms } from '../../engine/library.mjs'
import { dot, embed } from '../../engine/cartridge.mjs'
import { combine, order, slate } from '../../engine/ranking.mjs'
import { paired } from '../adaptation/report.mjs'
const digest = (s) => createHash('sha256').update(s).digest('hex')
function read(name, sha) {
  const content = readFileSync(join(process.argv[2], name))
  assert.equal(digest(content), sha)
  return JSON.parse(content)
}
const names = ['exact', 'lexical', 'library', 'boost', 'fusion', 'reranked']
function rank(docs, queries) {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE indexed_runs(id);CREATE TABLE snapshots(x);CREATE TABLE watches(afterRow,hit);
 CREATE TABLE denied(digest);CREATE TABLE memory_block(digest);CREATE TABLE coverage(run TEXT PRIMARY KEY,status);`)
  const records = new Map()
  const store = library(db, (id) => records.get(id))
  const code = new Map()
  for (const [id, text] of docs) {
    const source = { text, sha256: digest(text) }
    const r = { id, sources: [source], visibility: 'local', status: 'complete' }
    records.set(id, r)
    db.prepare("INSERT INTO coverage VALUES(?,'indexed')").run(id)
    store.add(r, 0, source)
    const ix = db.prepare('SELECT id FROM content_versions WHERE digest=?').get(source.sha256).id
    if (!code.has(ix)) code.set(ix, { text, vector: embed(text), ids: [] })
    code.get(ix).ids.push(id)
  }
  const sql = db.prepare(
    'SELECT rowid FROM version_fts WHERE version_fts MATCH ? ORDER BY rank,rowid DESC LIMIT 80',
  )
  for (const q of queries) {
    const { keys, names: quoted, tokens } = lookupTerms(q.question)
    const lookup = (list) =>
      list.length ? sql.all(list.map((w) => '"' + w + '"').join(' OR ')).map((x) => x.rowid) : []
    const exact = lookup([...keys, ...quoted])
    const lexical = lookup(tokens)
    const current = store.related(q.question).map((h) => h.occurrences[0].run)
    const boost = store.related(q.question, true).map((h) => h.occurrences[0].run)
    const v = embed(q.question)
    const dense = [...code.keys()]
      .map((id) => [id, dot(code.get(id).vector, v)])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 80)
      .map((x) => x[0])
    const fusion = combine(lexical, dense)
    const { features, ids } = slate(q.question, lexical, dense, (i) => code.get(i).text)
    const reranked = order([1, 2, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0], features).map((i) => ids[i])
    const selected = { exact, lexical, fusion, reranked }
    // One inspection returns one actual passage. A mirror is not a free extra hit.
    for (const k of names) {
      const top =
        k === 'boost'
          ? boost
          : k === 'library'
            ? current
            : selected[k].slice(0, 10).map((i) => code.get(i).ids.at(-1))
      q[k] = Number(q.gold.every((id) => top.includes(id)))
    }
  }
  db.close()
}
function report(rows) {
  return {
    n: rows.length,
    completeAtTen: Object.fromEntries(names.map((k) => [k, rows.reduce((s, r) => s + r[k], 0)])),
    boostMinusLexical: paired(rows, (r) => r.boost - r.lexical),
    libraryMinusLexical: paired(rows, (r) => r.library - r.lexical),
    subgroups: Object.fromEntries(
      Object.entries(Object.groupBy(rows, (r) => r.type)).map(([k, v]) => [
        k,
        [v.length, v.reduce((s, r) => s + r.library, 0)],
      ]),
    ),
  }
}
const locomo = read(
  'locomo.json',
  '79fa87e90f04081343b8c8debecb80a9a6842b76a7aa537dc9fdf651ea698ff4',
)
const turns = []
for (const [block, r] of locomo.entries()) {
  const docs = new Map(
    Object.entries(r.conversation)
      .filter(([k]) => /^session_\d+$/.test(k))
      .flatMap(([, v]) => v.map((d) => [d.dia_id, d.speaker + ' ' + d.text])),
  )
  const questions = r.qa
    .filter(
      (q) =>
        Number(q.category) !== 5 && q.evidence?.length && q.evidence.every((id) => docs.has(id)),
    )
    .map((q) => ({ block, gold: q.evidence, question: q.question, type: q.category }))
  rank(docs, questions)
  turns.push(...questions)
}
const long = read('long.json', '08d8dad4be43ee2049a22ff5674eb86725d0ce5ff434cde2627e5e8e7e117894')
const sessions = []
for (const r of long) {
  if (r.question_id.endsWith('_abs') || !r.answer_session_ids.length) continue
  const docs = new Map(
    r.haystack_sessions.map((s, i) => [
      r.haystack_session_ids[i],
      r.haystack_dates[i] + '\n' + s.map((v) => v.role + ' ' + v.content).join('\n'),
    ]),
  )
  const q = {
    block: r.question_id,
    question: r.question,
    gold: r.answer_session_ids,
    type: r.question_type,
  }
  rank(docs, [q])
  sessions.push(q)
}
console.log(JSON.stringify({ locomo: report(turns), longmemeval: report(sessions) }, null, 2))
