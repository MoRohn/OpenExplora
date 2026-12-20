import { safety } from '../web/safety.js'
import { inquiryLedger, identity } from './inquiry-ledger.mjs'
// Private, local ledger. It never feeds the redistributable training command.
import { policyLedger } from './research-policy.mjs'
import { parseSeries } from './outlook.mjs'
import { fieldStudies } from '../web/field-studies.js'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { rmSync } from 'node:fs'
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const sampleSeries = new Set(
  fieldStudies
    .filter((x) => /^(Hour|Year),/.test(x.sources[0]?.text))
    .map((x) => hash(parseSeries(x.sources).values)),
)
const roles =
  "CASE WHEN family='figure' THEN 'plot' WHEN family IN ('annual','sensor') THEN family ELSE 'measurement' END"
export function measured(r) {
  const end = r.steps.at(-1)?.artifact
  const groups =
    r.plan.method === 'table'
      ? r.steps[0]?.artifact?.groups
      : r.plan.method === 'matched'
        ? end?.pooled?.stats
        : r.plan.method === 'research' && end?.result?.status === 'supported'
          ? end.result.current?.groups
          : null
  if (groups?.length === 2 && groups.every((g) => Number.isFinite(g.mean)))
    return groups.map((g) => g.mean)
}
export function lessons(db, dir, off) {
  if (off) return null
  db.exec(`CREATE TABLE IF NOT EXISTS dispositions(run TEXT PRIMARY KEY,family TEXT,source TEXT,state TEXT,note TEXT,sequence TEXT);
 CREATE INDEX IF NOT EXISTS disposition_source ON dispositions(source);
 CREATE TABLE IF NOT EXISTS training_control(k TEXT PRIMARY KEY,v TEXT);
 CREATE TABLE IF NOT EXISTS windows(id TEXT PRIMARY KEY,started INTEGER,state TEXT,inputs TEXT,details TEXT);
 CREATE TABLE IF NOT EXISTS review_rewards(run TEXT PRIMARY KEY,source TEXT UNIQUE,arm TEXT,reward REAL);
 CREATE TABLE IF NOT EXISTS learning_exclusions(source TEXT PRIMARY KEY);`)
  db.exec(
    "DELETE FROM dispositions WHERE state='evidence' AND family IN ('matched','research') AND NOT EXISTS (SELECT 1 FROM training_control WHERE k='glimmerSchema')",
  )
  db.exec("INSERT OR IGNORE INTO training_control VALUES('glimmerSchema','1')")
  const policies = policyLedger(db)
  const inquiries = inquiryLedger(db)
  const sql = (q) => db.prepare(q)
  const get = (k) => sql('SELECT v FROM training_control WHERE k=?').get(k)?.v
  const set = (k, v) => sql('INSERT OR REPLACE INTO training_control VALUES(?,?)').run(k, v)
  function atomic(fn) {
    return (...args) => {
      if (db.isTransaction) return fn(...args)
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = fn(...args)
        db.exec('COMMIT')
        return result
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    }
  }
  // A bounded two-arm bandit updates Glimmer's reading strategy, never its truth criteria.
  function review() {
    const arms = ['direct', 'coverage'].map((arm) => {
      const row = sql('SELECT count(*) n,avg(reward) mean FROM review_rewards WHERE arm=?').get(arm)
      return { arm, ...row }
    })
    const total = arms.reduce((s, x) => s + x.n, 0)
    const value = (x) => (x.n ? x.mean + Math.sqrt((2 * Math.log(1 + total)) / x.n) : Infinity)
    return {
      arms,
      choice: get('enabled') === 'yes' && value(arms[1]) > value(arms[0]) ? 'coverage' : 'direct',
    }
  }
  function trace(r) {
    const start = {
      objective: r.problem?.outcome || r.rules[0],
      fixed: r.problem?.fixed,
      plan: r.plan.method,
      revision: r.revision,
      processor: r.plan.method === 'figure' ? 'luma/1' : 'extract/1',
      model: r.plan.policy?.version || r.model?.spec?.sha256 || 'deterministic',
      inputs: r.sources.map((s, i) => ({ i, digest: s.sha256, locator: s.locator })),
      entered: r.created,
    }
    return [
      start,
      ...r.steps.map((s, i) => ({
        step: s.id,
        actor: !i && r.plan.policy ? 'model' : 'operator',
        before: i,
        action: i ? r.steps[i - 1].next : r.plan.policy?.action || r.plan.method,
        observed: s.observation,
        ms: s.usage?.wallMs,
        artifact: hash(s.artifact),
      })),
      { outcome: r.status, revision: r.series?.number || 1, reason: r.reason },
    ]
  }
  function ingest(r) {
    if (r.visibility !== 'local') return
    if (safety(r)) return revoke(r.id)
    const series = r.plan.method === 'outlook' ? parseSeries(r.sources) : null
    const family = series ? (series.step === 6 ? 'sensor' : 'annual') : r.plan.method
    const values = r.steps[0]?.artifact?.groups
    const source =
      family === 'inquiry'
        ? identity(r.sources)
        : series
          ? hash(series.values)
          : family === 'table' && values?.length === 2
            ? hash(values.map((g) => g.points.map((x) => x.value).sort((a, b) => a - b)).sort())
            : hash(r.sources.map((x) => x.sha256).sort())
    let state = 'pending',
      note = 'Waiting for a complete checked result.'
    if (
      r.environment?.edition === 'lite' ||
      r.model?.policy === 'lite/1' ||
      r.imported ||
      r.parent ||
      r.lineage ||
      r.assembly ||
      r.sources.some(
        (s) =>
          /Correction|Sealed|Generated summary/i.test(s.kind) ||
          ((r.plan.study || series || family === 'inquiry') &&
            /\b(?:synthetic|fixture|demo|test|sealed|simulation|generated|derived|inference|prior computation)\b/i.test(
              s.kind + ' ' + s.locator,
            )),
      )
    ) {
      state = 'excluded'
      note = 'Imported or derived evidence. Review the original.'
    } else if (['stopped', 'failed'].includes(r.status)) {
      state = 'audit'
      note = 'Unresolved attempt. No reward.'
    } else if (r.status === 'complete') {
      if (series && sampleSeries.has(source)) {
        state = 'evidence'
        note = 'Public example. Kept out of private training.'
      } else if (series || family === 'figure' || measured(r)) {
        state = 'eligible'
        note = 'Independent numerical check available. Local use only.'
      } else {
        state = 'evidence'
        note = 'Retain the finding. No supported gradient target.'
      }
    }
    if (sql('SELECT 1 FROM learning_exclusions WHERE source=?').get(source)) {
      state = 'excluded'
      note = 'Excluded by owner.'
    }
    if (
      state === 'eligible' &&
      sql(
        "SELECT 1 FROM dispositions WHERE source=? AND run!=? AND state IN ('eligible','used','reserved')",
      ).get(source, r.id)
    ) {
      state = 'duplicate'
      note = 'Same reviewed inputs already recorded.'
    }
    if (
      state === 'eligible' &&
      family === 'research' &&
      r.problem &&
      get('enabled') === 'yes' &&
      r.model?.attempts?.length &&
      ['direct', 'coverage'].includes(r.model.strategy)
    ) {
      // Only a completed, independently recomputed run may score. No credit
      // for fluency, generated confidence, repeated sources or imported answers.
      const result = r.steps.at(-1).artifact.result
      const answer = r.model.attempts[0].answer
      const trace = r.steps[1].artifact.trace
      const needed =
        trace.needs?.filter((x) => x.required).map((x) => x.source) ??
        [
          trace.route?.site,
          trace.route?.table,
          trace.route?.register,
          ...trace.quality,
          trace.crosswalk?.link,
        ].filter(Number.isInteger)
      const direction =
        result.current.percent === 0 ? 'same' : result.current.percent > 0 ? 'rise' : 'fall'
      const ok =
        answer?.direction === direction &&
        answer.cause === 'unknown' &&
        needed.every((x) => answer.refs.includes(x))
      sql('INSERT OR IGNORE INTO review_rewards VALUES(?,?,?,?)').run(
        r.id,
        source,
        r.model.strategy,
        Number(ok),
      )
    }
    if (
      (state === 'eligible' ||
        (state === 'evidence' &&
          r.status === 'complete' &&
          ['unavailable', 'conflict'].includes(r.steps.at(-1)?.artifact.result?.status) &&
          r.steps[1]?.artifact.trace?.log?.length &&
          r.sources.some((s) => /^Dataset,Window,Row,/m.test(s.text)))) &&
      family === 'research' &&
      r.study &&
      get('enabled') === 'yes' &&
      !r.sources.some((s) =>
        /sealed|fixture|test|synthetic|simulation|demo|generated/i.test(s.kind + ' ' + s.locator),
      )
    ) {
      policies.append(r, source)
    }
    if (family === 'inquiry' && state === 'evidence') {
      note = 'Private learning paused. No reward.'
      if (get('enabled') === 'yes') ({ state, note } = inquiries.append(r, source))
    }
    sql('INSERT OR REPLACE INTO dispositions VALUES(?,?,?,?,?,?)').run(
      r.id,
      family,
      source,
      state,
      note,
      JSON.stringify(trace(r)),
    )
  }
  function inspect(id) {
    const row = sql('SELECT * FROM dispositions WHERE run=?').get(id)
    return row ? { ...row, sequence: JSON.parse(row.sequence) } : null
  }
  function revoke(id, remove = false) {
    const row = inspect(id)
    if (!row) return
    if (!remove) sql('INSERT OR IGNORE INTO learning_exclusions VALUES(?)').run(row.source)
    sql(
      "UPDATE dispositions SET state='excluded',note='Source removed or excluded.' WHERE source=?",
    ).run(row.source)
    sql('DELETE FROM review_rewards WHERE source=?').run(row.source)
    policies.forget(row.source)
    inquiries.forget(row.source)
    const revoked = new Set()
    for (const w of sql("SELECT * FROM windows WHERE state!='revoked' ORDER BY rowid").all()) {
      const refs = JSON.parse(w.inputs)
      if (
        !refs.some(
          (x) => x.source === row.source || revoked.has(x.parent) || revoked.has(x.controller),
        )
      )
        continue
      revoked.add(w.id)
      sql("UPDATE windows SET state='revoked',details='{}' WHERE id=?").run(w.id)
      for (const x of JSON.parse(w.inputs))
        sql(
          "UPDATE dispositions SET state='eligible',note='Rebuild from clean base.' WHERE run=? AND state IN ('used','reserved')",
        ).run(x.run)
      rmSync(join(dir, 'private', w.id), { recursive: true, force: true })
    }
    if (remove) sql('DELETE FROM dispositions WHERE run=?').run(id)
  }
  function pending() {
    return sql("SELECT * FROM windows WHERE state='running' ORDER BY started LIMIT 1").get()
  }
  function reserve() {
    if (pending()) return pending()
    const bucket = sql(
      `SELECT ${roles} role FROM dispositions WHERE state='eligible' GROUP BY role HAVING count(*)>=4 ORDER BY min(rowid) LIMIT 1`,
    ).get()
    if (!bucket) return
    const inputs = sql(
      `SELECT run,source,family FROM dispositions WHERE state='eligible' AND (${roles})=? ORDER BY rowid LIMIT 12`,
    ).all(bucket.role)
    const history = sql(
      "SELECT id,details FROM windows WHERE state='quarantined' ORDER BY rowid DESC",
    )
      .all()
      .filter((w) => {
        const d = JSON.parse(w.details)
        return d.role === bucket.role
      })
    const prior = history.find((w) => JSON.parse(w.details).acceptedForReplay)
    if (prior) inputs[0].parent = prior.id
    if (history.length) inputs[0].controller = history[0].id
    const id = hash(['glimmer-support/1', inputs])
    sql("INSERT OR REPLACE INTO windows VALUES(?,?,'running',?,'{}')").run(
      id,
      Date.now(),
      JSON.stringify(inputs),
    )
    for (const x of inputs)
      sql(
        "UPDATE dispositions SET state='reserved',note='Private evaluation in progress.' WHERE run=?",
      ).run(x.run)
    return pending()
  }
  function finish(w, result) {
    if (pending()?.id !== w.id) return false
    sql('UPDATE windows SET state=?,details=? WHERE id=?').run(
      result.error ? 'failed' : 'quarantined',
      JSON.stringify(result),
      w.id,
    )
    for (const x of JSON.parse(w.inputs))
      sql("UPDATE dispositions SET state=?,note=? WHERE run=? AND state='reserved'").run(
        result.error ? 'audit' : 'used',
        result.error
          ? 'Training failed. Review the window.'
          : 'Private trial only. No release approval.',
        x.run,
      )
    return true
  }
  function status() {
    const counts = Object.fromEntries(
      sql('SELECT state,count(*) n FROM dispositions GROUP BY state')
        .all()
        .map((x) => [x.state, x.n]),
    )
    const last = sql(
      'SELECT id,state,details,started FROM windows ORDER BY started DESC LIMIT 1',
    ).get()
    return {
      enabled: get('enabled') === 'yes',
      review: review(),
      research: policies.status(),
      inquiry: inquiries.status(),
      policy: get('glimmerPlot') || 'base',
      measurement: get('glimmerMeasurement') || 'base',
      available: !!sql(
        `SELECT 1 FROM dispositions WHERE state='eligible' GROUP BY ${roles} HAVING count(*)>=4 LIMIT 1`,
      ).get(),
      counts,
      last: last ? { ...last, details: JSON.parse(last.details) } : null,
    }
  }
  return {
    review,
    optimize: atomic(
      () => get('enabled') === 'yes' && (inquiries.optimize() || policies.optimize()),
    ),
    resetResearch: atomic(() => {
      inquiries.rollback()
      return policies.rollback()
    }),
    ingest,
    inspect,
    revoke: atomic(revoke),
    status,
    reserve: atomic(reserve),
    finish: atomic(finish),
    set,
    pending,
    parent(id) {
      const row = sql("SELECT details FROM windows WHERE id=? AND state='quarantined'").get(id)
      if (row) return JSON.parse(row.details)
    },
  }
}
