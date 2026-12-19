import { createHash } from 'node:crypto'
const sha = (text) => createHash('sha256').update(text).digest('hex')
const terms = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+(?:[-_./:][\p{L}\p{N}]+)*/gu) || []
const exact = (t) =>
  /\d|[-_./:]|^(?:no|never|not|except|exclude|discard|include|provisional|revision|edition|kwh|kw|kg|ml|mm|hz|mpa)$/.test(
    t,
  )
export function lookupTerms(s) {
  const words = [...new Set(terms(s))]
  const keys = words.filter(exact)
  const names = [...s.matchAll(/["“]([^"”]+)["”]/g)]
    .map((m) => m[1].toLowerCase().replaceAll('\u0000', ''))
    .filter((x) => /[\p{L}\p{N}]/u.test(x))
  return {
    keys,
    names,
    tokens: [
      ...new Set([
        ...keys,
        ...names,
        ...words.filter((t) => !exact(t) && t.length > 1).slice(0, 22),
      ]),
    ],
  }
}
export function library(db, get) {
  const sql = (s) => db.prepare(s)
  db.exec(`CREATE TABLE IF NOT EXISTS content_versions(id INTEGER PRIMARY KEY,digest TEXT UNIQUE);
 CREATE VIRTUAL TABLE IF NOT EXISTS version_fts USING fts5(body);
 CREATE TABLE IF NOT EXISTS occurrence(id INTEGER PRIMARY KEY AUTOINCREMENT,run TEXT,position INTEGER,version INTEGER,known TEXT,origin TEXT,role TEXT,UNIQUE(run,position));
 CREATE INDEX IF NOT EXISTS version_links ON occurrence(version,known);
 CREATE TABLE IF NOT EXISTS typed_lookup(term TEXT,version INTEGER,PRIMARY KEY(term,version));
 CREATE INDEX IF NOT EXISTS typed_versions ON typed_lookup(version);
 CREATE TABLE IF NOT EXISTS library_revision(version INTEGER PRIMARY KEY);`)
  if (!sql('SELECT 1 FROM library_revision WHERE version=1').get()) {
    // Old FTS rows were per occurrence. Rebuild from authorized originals in idle batches.
    db.exec(`SAVEPOINT library_upgrade;
 DELETE FROM indexed_runs;DELETE FROM snapshots;
 UPDATE watches SET afterRow=0,hit=NULL;
 INSERT INTO library_revision VALUES(1);RELEASE library_upgrade`)
  }
  const eligible = ` FROM occurrence o JOIN content_versions v ON v.id=o.version JOIN coverage c ON c.run=o.run AND c.status='indexed'
 WHERE NOT EXISTS(SELECT 1 FROM denied d WHERE d.digest=v.digest)
 AND NOT EXISTS(SELECT 1 FROM memory_block b WHERE b.digest=v.digest)`
  function add(r, pos, source) {
    const body = source.text
    if (!body || sha(body) !== source.sha256) return
    let id = sql('SELECT id FROM content_versions WHERE digest=?').get(source.sha256)?.id
    if (!id) {
      id = sql('INSERT INTO content_versions(digest) VALUES(?)').run(source.sha256).lastInsertRowid
      sql('INSERT INTO version_fts(rowid,body) VALUES(?,?)').run(id, body)
      const put = sql('INSERT INTO typed_lookup VALUES(?,?)')
      for (const key of lookupTerms(body).keys) put.run(key, id)
    }
    const origin = source.locator?.match(/(?:^|\|)origin=([^|]+)/)?.[1] || null
    sql(
      'INSERT OR IGNORE INTO occurrence(run,position,version,known,origin,role) VALUES(?,?,?,?,?,?)',
    ).run(r.id, pos, id, r.created || null, origin, pos < 0 ? 'computation' : 'original')
  }
  function remove(run) {
    const ids = sql('SELECT DISTINCT version FROM occurrence WHERE run=?').all(run)
    sql('DELETE FROM occurrence WHERE run=?').run(run)
    for (const { version } of ids)
      if (!sql('SELECT 1 FROM occurrence WHERE version=?').get(version)) {
        sql('DELETE FROM typed_lookup WHERE version=?').run(version)
        sql('DELETE FROM version_fts WHERE rowid=?').run(version)
        sql('DELETE FROM content_versions WHERE id=?').run(version)
      }
  }
  function reopen(id) {
    const row = sql('SELECT o.*,v.digest' + eligible + ' AND o.id=?').get(id)
    if (!row) return null
    const r = get(row.run)
    if (
      !r ||
      r.imported ||
      r.assembly ||
      r.lineage ||
      r.visibility === 'public' ||
      (r.status && r.status !== 'complete')
    )
      return null
    const source =
      row.position < 0
        ? {
            kind: 'Prior computation',
            label: 'Previous Exploration',
            text: r.question + '\n' + r.steps.at(-1).observation,
            locator: r.id,
          }
        : r.sources[row.position]
    if (!source || sha(source.text) !== row.digest) return null
    return { ...row, source }
  }
  function related(q, boost = false) {
    const { keys, names, tokens } = lookupTerms(q)
    if (!tokens.length) return []
    const query = tokens.map((t) => '"' + t.replaceAll('"', '""') + '"').join(' OR ')
    // Protect constraints at intake. Extra scoring is an offline ablation only.
    const match = `SELECT rowid version FROM version_fts WHERE version_fts MATCH ? AND EXISTS(SELECT 1 ${eligible} AND o.version=version_fts.rowid)`
    const rows = boost
      ? sql(
          match +
            ` ORDER BY (SELECT count(*) FROM typed_lookup WHERE version=version_fts.rowid AND term IN (SELECT value FROM json_each(?))) DESC,
 (SELECT count(*) FROM json_each(?) WHERE instr(lower(version_fts.body),value)>0) DESC,rank,rowid DESC LIMIT 60`,
        ).all(query, JSON.stringify(keys), JSON.stringify(names))
      : sql(match + ' ORDER BY rank,rowid DESC LIMIT 60').all(query)
    const links = sql(
      'SELECT o.id,o.run,o.position,o.known,o.origin,o.role' +
        eligible +
        ' AND o.version=? ORDER BY o.position<0,o.id DESC',
    )
    const hits = []
    for (const row of rows) {
      const occurrences = links.all(row.version)
      const first = reopen(occurrences[0]?.id)
      if (first) hits.push({ run: first.run, source: first.source, occurrences })
      if (hits.length === 10) break
    }
    return hits
  }
  function watch(w) {
    return sql(
      'SELECT o.run' +
        eligible +
        ' AND o.version IN (SELECT rowid FROM version_fts WHERE version_fts MATCH ?) AND o.id>? AND o.position>=0 AND o.version NOT IN (SELECT version FROM occurrence WHERE run=?) ORDER BY o.id LIMIT 1',
    ).get('"' + w.term.replaceAll('"', '""') + '"', w.afterRow, w.id)
  }
  return { add, remove, reopen, related, watch, eligible }
}
