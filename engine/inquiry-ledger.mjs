// Private shadow policies. No model state in a shareable Exploration.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { parseInquiry, prepare, menus, inquiry } from './inquiry.mjs'
import { start, iterate, walk, next, problem } from './inquiry-switch.mjs'
const hash = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex')
const keys = (d) =>
  d.rows.map((v) => hash([d.kind, v.x ?? v.text.toLowerCase().replace(/\s+/g, ' ')]))
export const identity = (sources) => hash(keys(parseInquiry(sources)).sort())
export function inquiryLedger(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS inquiry_cases(source TEXT PRIMARY KEY,kind TEXT,role TEXT,body TEXT,checksum TEXT);
 CREATE TABLE IF NOT EXISTS inquiry_inputs(token TEXT PRIMARY KEY,source TEXT);
 CREATE TABLE IF NOT EXISTS inquiry_updates(kind TEXT,body TEXT,checksum TEXT);
 CREATE INDEX IF NOT EXISTS inquiry_queue ON inquiry_cases(kind,role);`)
  const sql = (s) => db.prepare(s)
  function checked(r) {
    const obj = JSON.parse(r.body)
    if (hash(obj) !== r.checksum)
      throw Error('Inconsistent private inquiry state. Roll back local trials.')
    return obj
  }
  function latest(kind) {
    const r = sql('SELECT * FROM inquiry_updates WHERE kind=? ORDER BY rowid DESC LIMIT 1').get(
      kind,
    )
    return r ? checked(r) : null
  }
  function append(r, source) {
    const a = r.steps.at(-1).artifact
    // Recompute the action paths and payoffs from the original inputs.
    if (
      !isDeepStrictEqual(
        a,
        inquiry(r, (_, __, artifact) => artifact),
      )
    )
      throw Error('Changed inquiry feedback.')
    const d = parseInquiry(r.sources)
    const tokens = keys(d)
    const query = sql('SELECT 1 FROM inquiry_inputs WHERE token=?')
    if (tokens.some((k) => query.get(k)))
      return { state: 'duplicate', note: 'Repeated inputs. No new reward.' }
    const { kind } = d
    const state = latest(kind)?.state ?? start(kind)
    const observed = a.closed ? [] : d.answers.flatMap((y, i) => (y === null ? [] : [{ i, y }]))
    const { rule, i: first } = next(state, prepare(r.question, d), observed)
    const note = 'Local shadow · ' + menus[kind][rule] + ' starts with ' + d.rows[first].id + '. '
    if (!a.closed) return { state: 'evidence', note: note + 'Review incomplete. No reward.' }
    const result = walk(state, problem({ question: r.question, text: r.sources[0].text }, kind))
    const row = {
      id: r.id,
      stamp: hash([r.question, r.sources]),
      reward: result.reward,
      baseline: a.all[a.baseline].reward,
      rules: result.rules,
    }
    for (const k of tokens) sql('INSERT INTO inquiry_inputs VALUES(?,?)').run(k, source)
    sql("INSERT INTO inquiry_cases VALUES(?,?,'pending',?,?)").run(
      source,
      kind,
      JSON.stringify(row),
      hash(row),
    )
    return {
      state: 'evidence',
      note:
        note +
        'Average recovery ' +
        (row.reward * 100).toFixed(2) +
        '%. Available for private trials only.',
    }
  }
  const due = () =>
    sql(
      "SELECT kind FROM inquiry_cases WHERE role='pending' GROUP BY kind HAVING count(*)>=4 ORDER BY min(rowid) LIMIT 1",
    ).get()?.kind
  // Fetch only authorized original snapshots. The learning tables contain
  // no copies of text, answers or vectors of measured properties.
  function replay(entry) {
    const { id, stamp } = checked(entry)
    const record = sql('SELECT record FROM runs WHERE id=?').get(id)?.record
    const r = record && JSON.parse(record)
    if (
      !r ||
      r.visibility !== 'local' ||
      r.status !== 'complete' ||
      hash([r.question, r.sources]) !== stamp ||
      identity(r.sources) !== entry.source
    )
      throw Error('Withdrawn or changed inquiry evidence.')
    return problem({ question: r.question, text: r.sources[0].text }, entry.kind)
  }
  function optimize() {
    const kind = due()
    if (!kind) return false
    const group = sql(
      "SELECT * FROM inquiry_cases WHERE role='pending' AND kind=? ORDER BY rowid LIMIT 4",
    ).all(kind)
    const old = sql(
      "SELECT * FROM inquiry_cases WHERE role='probe' AND kind=? ORDER BY rowid DESC LIMIT 24",
    )
      .all(kind)
      .map(replay)
    const prev = latest(kind)
    const parent = prev?.state ?? start(kind)
    const rows = group.map(replay)
    const u = iterate(parent, rows.slice(0, 3), rows.slice(3), old, 'recursive')
    const decisions = group.map(checked)
    const monitoring = {
      shadow: decisions.reduce((s, v) => s + v.reward, 0) / 4,
      baseline: decisions.reduce((s, v) => s + v.baseline, 0) / 4,
    }
    const report = {
      ...u,
      monitoring,
      parent: hash(parent),
      successor: hash(u.state),
      inputs: group.map((r) => r.source),
    }
    sql('INSERT INTO inquiry_updates VALUES(?,?,?)').run(kind, JSON.stringify(report), hash(report))
    group.forEach((r, i) =>
      sql('UPDATE inquiry_cases SET role=? WHERE source=?').run(
        i === 3 ? 'probe' : 'fit',
        r.source,
      ),
    )
    return true
  }
  function status() {
    const families = sql('SELECT kind,count(*) n FROM inquiry_cases GROUP BY kind ORDER BY kind')
      .all()
      .map(({ kind, n }) => {
        const u = latest(kind)
        const windows = sql('SELECT count(*) n FROM inquiry_updates WHERE kind=?').get(kind).n
        return {
          kind,
          n,
          windows,
          latest: u
            ? {
                accepted: u.accepted,
                prior: u.prior,
                candidate: u.trial,
                monitoring: u.monitoring,
                before: u.before,
                after: u.after,
                decisions: u.counts,
                parent: u.parent,
                successor: u.successor,
              }
            : null,
        }
      })
    return { due: !!due(), families }
  }
  function forget(source) {
    const row = sql('SELECT kind FROM inquiry_cases WHERE source=?').get(source)
    if (!row) return
    // Erase the dependent branch, including prequential decisions on later cases.
    clear(row.kind)
  }
  function clear(kind) {
    sql(
      "UPDATE dispositions SET note='Private shadow comparison cleared.' WHERE family='inquiry' AND state='evidence' AND note LIKE 'Local shadow · %' AND (source IN (SELECT source FROM inquiry_cases WHERE kind=?) OR source NOT IN (SELECT source FROM inquiry_cases))",
    ).run(kind)
    sql(
      'DELETE FROM inquiry_inputs WHERE source IN (SELECT source FROM inquiry_cases WHERE kind=?)',
    ).run(kind)
    sql('DELETE FROM inquiry_cases WHERE kind=?').run(kind)
    sql('DELETE FROM inquiry_updates WHERE kind=?').run(kind)
  }
  return { append, optimize, status, forget, rollback: () => Object.keys(menus).forEach(clear) }
}
