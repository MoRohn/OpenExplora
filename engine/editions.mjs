import { playbook, inspectionPlan } from './playbook.mjs'
import { parseRegister, date, decide } from './register.mjs'
// Materialize dependencies, never reuse a cached verdict for a live question.
export function editions(db, store, get) {
  const sql = (s) => db.prepare(s)
  db.exec(`CREATE TABLE IF NOT EXISTS edition_refs(handle INTEGER PRIMARY KEY,scope TEXT,role TEXT);
 CREATE INDEX IF NOT EXISTS edition_scope ON edition_refs(scope);
 CREATE TABLE IF NOT EXISTS edition_pending(run TEXT,scope TEXT,PRIMARY KEY(run,scope));
 CREATE TABLE IF NOT EXISTS edition_dirty(scope TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS evidence_sets(scope TEXT,at TEXT,snapshot TEXT,state TEXT,PRIMARY KEY(scope,at));
 CREATE TABLE IF NOT EXISTS evidence_members(scope TEXT,at TEXT,handle INTEGER,role TEXT,PRIMARY KEY(scope,at,handle));
 CREATE INDEX IF NOT EXISTS member_link ON evidence_members(handle);`)
  const book = playbook(db)
  const invalidate = (scope) => {
    book.forget(scope)
    sql('INSERT OR IGNORE INTO edition_dirty VALUES(?)').run(scope)
    sql('DELETE FROM evidence_members WHERE scope=?').run(scope)
    sql('DELETE FROM evidence_sets WHERE scope=?').run(scope)
  }
  function track(r) {
    if (sql("SELECT 1 FROM dependencies WHERE run=? AND kind='memory'").get(r.id)) return
    if (r.imported || r.lineage || r.assembly || r.visibility !== 'local' || r.parent) return
    if (!['queued', 'waiting', 'paused'].includes(r.status))
      sql('DELETE FROM edition_pending WHERE run=?').run(r.id)
    if (!['queued', 'complete'].includes(r.status)) return
    for (const [i, s] of r.sources.entries()) {
      if (
        /Prior computation|Derived|Generated|Model inference|Simulation|Plot region/i.test(s.kind)
      )
        continue
      let item
      try {
        item = parseRegister(s.text)
      } catch {
        continue
      }
      if (!item) continue
      const { scope, role } = item
      if (r.status === 'queued') {
        if (sql('INSERT OR IGNORE INTO edition_pending VALUES(?,?)').run(r.id, scope).changes)
          invalidate(scope)
      } else {
        const ref = sql('SELECT id FROM occurrence WHERE run=? AND position=?').get(r.id, i)
        if (
          ref &&
          sql('INSERT OR IGNORE INTO edition_refs VALUES(?,?,?)').run(ref.id, scope, role).changes
        )
          invalidate(scope)
      }
    }
  }
  function remove(id) {
    sql('DELETE FROM edition_pending WHERE run=?').run(id)
    for (const x of sql(
      'SELECT e.* FROM edition_refs e JOIN occurrence o ON o.id=e.handle WHERE o.run=?',
    ).all(id)) {
      invalidate(x.scope)
      sql('DELETE FROM edition_refs WHERE handle=?').run(x.handle)
    }
  }
  function inspect({ id, question, at, known, except, historical = false, today = false }) {
    const start = performance.now()
    if (typeof known !== 'undefined' && known !== null && !date(known))
      throw Error('Invalid knowledge date.')
    if (at && !date(at)) throw Error('Invalid register date.')
    const r = id ? get(id) : null
    if (id && (!r || r.imported || r.visibility !== 'local' || r.status !== 'complete')) return null
    const q = r?.question || question || ''
    const matches = r
      ? sql(
          'SELECT DISTINCT scope FROM edition_refs e JOIN occurrence o ON e.handle=o.id WHERE o.run=?',
        ).all(id)
      : sql(
          'SELECT DISTINCT scope FROM edition_refs WHERE scope IN (SELECT value FROM json_each(?))',
        ).all(
          JSON.stringify(
            q
              .toUpperCase()
              .match(/[A-Z][A-Z0-9._:/-]*/g)
              ?.map((k) => k.replace(/\.$/, '')) || [],
          ),
        )
    if (matches.length !== 1) return null
    const scope = matches[0].scope
    const rows = sql(
      'SELECT o.id,o.known,o.origin,o.version,v.digest' +
        store.eligible +
        ' AND o.id IN (SELECT handle FROM edition_refs WHERE scope=?) ORDER BY o.known,o.id',
    ).all(scope)
    const weekday = (name, dates) => {
      const index = [
        'sunday',
        'monday',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
        'saturday',
      ].indexOf(name.toLowerCase())
      const matches = [...new Set(dates.filter((day) => new Date(day).getUTCDay() === index))]
      return matches.length === 1 ? matches[0] : null
    }
    const requested = today
      ? null
      : known ||
        q.match(
          /(?:known|knew|information available) (?:on |by )?(\d{4}-\d\d-\d\d|\w+day)\b/i,
        )?.[1] ||
        q.match(/using (\w+day)(?:['’]s)? information/i)?.[1]
    const day =
      requested && !date(requested)
        ? weekday(requested, rows.map((r) => r.known?.slice(0, 10)).filter(Boolean))
        : requested
    if (requested && !day)
      return {
        scope,
        blocked: 'Use an unambiguous knowledge date, for example “as known on 2026-12-15”.',
      }
    const cutoff = day ? day + 'T23:59:59.999Z' : null
    // The occurrence list is filtered before grouping. Reopen one authorized
    // original for each version, retaining every surviving locator handle.
    function collect(cut, drop) {
      const map = new Map()
      for (const row of rows) {
        if (!row.known || (cut && row.known > cut) || row.id === drop) continue
        if (!map.has(row.version)) {
          const ref = store.reopen(row.id)
          if (!ref) continue
          const parsed = parseRegister(ref.source.text)
          if (!parsed || parsed.scope !== scope) continue
          map.set(row.version, {
            ...parsed,
            id: row.id,
            digest: row.digest,
            known: row.known,
            locator: ref.source.locator,
            label: ref.source.label,
            published: ref.source.locator.match(/(?:^|\|)published=(\d{4}-\d\d-\d\d)/)?.[1] || null,
            excerpt: parsed.role === 'policy' ? ref.source.text : ref.source.text.split('\n')[0],
            handles: [],
            origins: [],
          })
        }
        const e = map.get(row.version)
        e.handles.push(row.id)
        if (row.origin && !e.origins.includes(row.origin)) e.origins.push(row.origin)
      }
      return [...map.values()]
    }
    const all = collect(cutoff, except)
    const dates = [...new Set(all.filter((t) => t.role === 'measurements').map((t) => t.at))]
    const effective =
      at || q.match(/(?:effective|applied|as of) (?:on )?(\d{4}-\d\d-\d\d|\w+day)\b/i)?.[1]
    const target = effective
      ? date(effective)
        ? effective
        : weekday(effective, dates)
      : dates.length === 1
        ? dates[0]
        : null
    if (!target || !dates.includes(target))
      return {
        scope,
        blocked:
          'Specify an available register date with “as of YYYY-MM-DD” or supply the dated readings.',
        dates,
      }
    if (
      (!cutoff || cutoff >= new Date().toISOString()) &&
      sql('SELECT 1 FROM edition_pending WHERE scope=?').get(scope)
    )
      return {
        scope,
        blocked: 'A source for this register is still being checked. Recalculate when it finishes.',
      }
    const read = (entries) => {
      const selected = entries.filter((x) =>
        x.role === 'measurements'
          ? x.at === target
          : x.from <= target && (!x.until || target < x.until),
      )
      if (!selected.some((x) => x.role === 'measurements')) return null
      const result = decide(selected, target)
      const evidence = selected.map(({ rows, ...item }) => item)
      return { ...result, evidence, search: inspectionPlan(result, evidence) }
    }
    let current = read(all)
    const earliest = all.find((x) => x.at === target)?.known
    const then = r?.created || earliest
    const thenLimit = cutoff && cutoff < then ? cutoff : then
    const prior = read(collect(thenLimit))
    if (historical) {
      current = read(collect(thenLimit, except))
      if (!current) return { scope, blocked: 'No eligible readings at this point in the archive.' }
    }
    if (
      !historical &&
      !cutoff &&
      !except &&
      sql('SELECT snapshot FROM evidence_sets WHERE scope=? AND at=?').get(scope, target)
        ?.snapshot !== current.snapshot
    ) {
      book.observe(current, performance.now() - start)
      sql('INSERT OR REPLACE INTO evidence_sets VALUES(?,?,?,?)').run(
        scope,
        target,
        current.snapshot,
        current.reason || current.result.direction,
      )
      sql('DELETE FROM evidence_members WHERE scope=? AND at=?').run(scope, target)
      const put = sql('INSERT INTO evidence_members VALUES(?,?,?,?)')
      for (const e of current.evidence)
        for (const handle of e.handles)
          put.run(
            scope,
            target,
            handle,
            current.superseded.includes(e.id)
              ? 'superseded'
              : e.role === 'policy' && current.reason
                ? 'contradiction'
                : e.role,
          )
      sql('DELETE FROM edition_dirty WHERE scope=?').run(scope)
    }
    return {
      scope,
      then,
      cutoff: historical ? thenLimit : cutoff,
      target,
      prior,
      current,
      historical,
      except: except || null,
    }
  }
  return { inspect, remove, track, invalidate, book }
}
