import { compose } from '../web/story.js'
import { displayStory } from '../web/research-report.js'
import { guard, safety } from '../web/safety.js'
import { lanes } from './lanes.mjs'
import { allowance } from './governor.mjs'
import { compileStudy } from './study.mjs'
import { evidenceGraph } from './evidence-graph.mjs'
import { archiveSearch } from './archive-search.mjs'
import { lessons } from './lessons.mjs'
import { continuity } from './continuity.mjs'
import { forecastInput } from './predictions.mjs'
import { memory } from './learning.mjs'
import { kernel, accelerated } from './kernel.mjs'
import { observe } from './observe.mjs'
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import { execFileSync, spawn } from 'node:child_process'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { accepted, directive, hash, requireThat, pack } from './record.mjs'
export function worker(action, data, timeout = 10000, signal) {
  const planner = action === 'forecast'
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        '--permission',
        ...(planner
          ? [
              '--allow-fs-read=' + join(process.cwd(), 'engine/predictions.mjs'),
              '--allow-fs-read=' + join(process.cwd(), 'engine/forecast.mjs'),
            ]
          : [
              '--allow-fs-read=' + join(process.cwd(), 'engine'),
              '--allow-fs-read=' + join(process.cwd(), 'web/plans.js'),
              '--allow-fs-read=' + join(process.cwd(), 'web/design.js'),
              '--allow-fs-read=' + join(process.cwd(), 'web/story.js'),
              '--allow-fs-read=' + join(process.cwd(), 'web/measurements.js'),
            ]),
        '--max-old-space-size=96',
        planner ? 'engine/forecast.mjs' : 'engine/worker.mjs',
      ],
      {
        signal,
        timeout: Math.max(1, Math.min(10000, Math.floor(timeout))),
        env: { LANG: 'en_US.UTF-8' },
      },
    )
    let out = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (b) => {
      out += b
      if (out.length > 2000000) child.kill()
    })
    child.stderr.resume()
    child.stdin.on('error', () => {})
    child.on('error', reject)
    child.on('close', (_code, signal) => {
      // A killed subprocess did not return an engine decision. A validation error
      // returned in JSON is deterministic and must never be retried as a crash.
      if (signal) {
        reject(Object.assign(Error('Worker interrupted.'), { code: 'OE_WORKER_EXIT' }))
        return
      }
      try {
        const { result, error } = JSON.parse(out)
        if (error) reject(Error(error))
        else resolve(result)
      } catch {
        reject(Error('Worker exhausted its budget.'))
      }
    })
    child.stdin.end(JSON.stringify({ action, data }))
  })
}
function pressure(dir, mode) {
  if (fs.statfsSync(dir).bavail * fs.statfsSync(dir).bsize < 1e9) return 'Low disk space'
  if (mode === 'once') return ''
  if (process.platform !== 'darwin') return mode === 'idle' ? 'Idle detection requires macOS' : ''
  const read = (cmd, args) => execFileSync(cmd, args, { timeout: 2000, encoding: 'utf8' })
  try {
    if (read('/usr/bin/pmset', ['-g', 'batt']).includes('Battery Power'))
      return 'Waiting for AC power'
    if (/CPU_Speed_Limit\s*=\s*(?!100\b)\d+/.test(read('/usr/bin/pmset', ['-g', 'therm'])))
      return 'Waiting for thermal headroom'
    if (
      mode === 'idle' &&
      Number(
        read('/usr/sbin/ioreg', ['-c', 'IOHIDSystem', '-d', '1', '-r']).match(
          /"HIDIdleTime" = (\d+)/,
        )?.[1] || 0,
      ) < 60e9
    )
      return 'Waiting for one minute of inactivity'
  } catch {
    return 'Power state unavailable'
  }
  return ''
}
export function queue(dir, revision, isPublic = false, policy = {}) {
  const width = isPublic && policy.workers === 2 ? 2 : 1
  const metrics = {
    starts: 0,
    hits: 0,
    sent: 0,
    highKiB: 0,
    steps: 0,
    workers: width,
    workerMs: 0,
    verifyMs: 0,
    commitMs: 0,
    expired: 0,
  }
  const pool = isPublic && policy.reuse ? lanes(width, metrics) : null
  const outstanding = new Map()
  const clock = policy.clock || Date.now
  const eligible = policy.pressure || ((mode) => pressure(dir, mode))
  const db = new DatabaseSync(join(dir, 'archive.sqlite'))
  const version = db.prepare('PRAGMA user_version').get().user_version
  if (version > (isPublic ? 3 : 1)) {
    db.close()
    throw Error(
      'This Library needs a newer OpenExplora. Open the newer edition or restore a matching backup.',
    )
  }
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,record TEXT,owner TEXT,updated INTEGER);
 CREATE VIRTUAL TABLE IF NOT EXISTS library USING fts5(id UNINDEXED,question,summary);
 CREATE INDEX IF NOT EXISTS ready ON runs(json_extract(record,'$.status'),updated);
 CREATE TABLE IF NOT EXISTS usage(day TEXT PRIMARY KEY, ms REAL);`)
  if (isPublic) db.exec('PRAGMA secure_delete=ON')
  if (!isPublic)
    db.exec(
      'CREATE TABLE IF NOT EXISTS requests(ticket TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, run TEXT UNIQUE NOT NULL); CREATE TRIGGER IF NOT EXISTS release_ticket AFTER DELETE ON runs BEGIN DELETE FROM requests WHERE run=old.id; END;',
    )
  const visible = (id) =>
    !isPublic ||
    !!sql('SELECT 1 FROM publications WHERE run=? AND last_activity>?').get(
      id,
      clock() - idleWindow,
    )
  const receipt = (owner) => {
    const found = sql(
      'SELECT run,created FROM publications WHERE owner=? ORDER BY created DESC,rowid DESC LIMIT 1',
    ).get(owner)
    return found && !visible(found.run) ? { withdrawn: true } : found
  }
  const get = (id) =>
    JSON.parse(db.prepare('SELECT record FROM runs WHERE id=?').get(id)?.record || 'null')
  const ledger = lessons(db, dir, isPublic)
  const knowledge = memory(db, get, isPublic)
  const archive = continuity(db, get, { ...policy, off: isPublic })
  const retrieval = isPublic ? null : archiveSearch(db, get, ledger)
  const graph = isPublic ? null : evidenceGraph(db, get)
  if (!version && !isPublic) db.exec('PRAGMA user_version=1')
  const sql = (s) => db.prepare(s)
  const tx = (f) => {
    if (db.isTransaction) return f()
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = f()
      db.exec('COMMIT')
      return result
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  // Public schema 2 is deliberately unreadable by the old expiry worker.
  // A publication owns its attribution, moderation state and retry proof.
  // The activity clock is independent of admission and record timestamps.
  function indexRecord(r) {
    const story = isPublic && r.status === 'complete' ? displayStory(r, compose(r)) : null
    const brief = story?.brief
    const summary = isPublic
      ? [
          ...r.steps.map((s) => s.observation),
          story?.title,
          story?.lead,
          story?.turn,
          brief?.answer,
          ...(brief?.paragraphs || []),
          ...(brief?.findings || []).map((f) => f.text),
        ]
          .filter(Boolean)
          .join('\n')
      : r.steps.at(-1)?.observation || ''
    sql('INSERT INTO library VALUES(?,?,?)').run(r.id, r.question, summary)
  }
  function rebuildPublic() {
    requireThat(isPublic, 'Public archive only.')
    tx(() => {
      db.exec('DELETE FROM library')
      for (const row of sql('SELECT record FROM runs').iterate()) {
        const r = JSON.parse(row.record)
        requireThat(r.visibility === 'public', 'Unexpected private record.')
        indexRecord(r)
      }
    })
  }
  if (isPublic && version < 2)
    tx(() => {
      db.exec(`CREATE TABLE IF NOT EXISTS receipts(owner TEXT PRIMARY KEY,run TEXT UNIQUE,ticket TEXT,fingerprint TEXT,created INTEGER,reports INTEGER DEFAULT 0);
      CREATE TABLE publications(run TEXT PRIMARY KEY,owner TEXT,created INTEGER,retry TEXT,reports INTEGER DEFAULT 0,collection TEXT UNIQUE);
      CREATE INDEX by_publisher ON publications(owner,created);
      ALTER TABLE receipts RENAME TO legacy;
      CREATE TABLE receipts(run TEXT PRIMARY KEY,owner TEXT,created INTEGER);`)
      const insert = sql(
        'INSERT INTO publications(run,owner,created,retry,reports) VALUES(?,?,?,?,?)',
      )
      for (const c of sql('SELECT * FROM legacy').iterate())
        insert.run(
          c.run,
          c.owner,
          c.created,
          c.ticket ? hash(c.ticket + c.fingerprint) : null,
          c.reports,
        )
      db.exec(`INSERT OR IGNORE INTO publications(run,owner,created) SELECT id,owner,updated FROM runs;
      INSERT INTO receipts SELECT run,owner,created FROM legacy;
      DROP TABLE legacy;
      CREATE INDEX receipt_age ON receipts(created);`)
      db.exec('PRAGMA user_version=2')
    })
  if (isPublic && version < 3)
    tx(() => {
      db.exec(`ALTER TABLE publications ADD COLUMN last_activity INTEGER;
        CREATE INDEX by_activity ON publications(last_activity) WHERE last_activity IS NOT NULL;`)
      // Prior versions kept no view history. Start a full window once, only for live records.
      sql('UPDATE publications SET last_activity=? WHERE run IN (SELECT id FROM runs)').run(clock())
      rebuildPublic()
      db.exec('PRAGMA user_version=3')
    })
  const idleWindow = 90 * 86400000
  function activity(id) {
    const now = clock()
    return (
      isPublic &&
      sql(
        'UPDATE publications SET last_activity=max(last_activity,?) WHERE run=? AND last_activity>?',
      ).run(now, id, now - idleWindow).changes === 1
    )
  }
  // A local operator may authorize a fixed list for one existing session.
  // No grant is accepted from the request or included in the public record.
  function collectionKey(owner, d) {
    if (d.plan.depth !== 'deep' || !d.sources.length) return null
    try {
      const grant = JSON.parse(fs.readFileSync(join(dir, 'collection.json'), 'utf8'))
      const key = hash(d.question)
      if (
        grant.owner === owner &&
        Number.isSafeInteger(grant.expires) &&
        grant.expires > clock() &&
        grant.expires <= clock() + 86400000 &&
        Array.isArray(grant.questions) &&
        grant.questions.length <= 10 &&
        grant.questions.includes(key)
      )
        return key
    } catch {}
    return null
  }
  const spend = (ms) =>
    sql('INSERT INTO usage VALUES(?,?) ON CONFLICT(day) DO UPDATE SET ms=ms+excluded.ms').run(
      new Date(clock()).toISOString().slice(0, 10),
      ms,
    )
  // Work outside a step has its own durable receipt. The operation groups
  // retries without storing prompts, ticket contents, or an evidence locator.
  if (!isPublic)
    db.exec(`CREATE TABLE IF NOT EXISTS activity(
    id TEXT PRIMARY KEY, operation TEXT NOT NULL, kind TEXT NOT NULL,
    start INTEGER NOT NULL, end INTEGER, ms INTEGER, state TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS by_operation ON activity(operation)`)
  function beginActivity(kind, key) {
    requireThat(!isPublic && /^[a-z-]{1,32}$/.test(kind), 'Private activity only.')
    const id = randomUUID()
    sql("INSERT INTO activity VALUES(?,?,?,?,NULL,NULL,'active')").run(
      id,
      key ? hash(String(key)) : id,
      kind,
      clock(),
    )
    const started = performance.now()
    return () =>
      tx(() => {
        const ms = Math.ceil(performance.now() - started)
        if (
          sql("UPDATE activity SET end=?,ms=?,state='settled' WHERE id=? AND state='active'").run(
            clock(),
            ms,
            id,
          ).changes
        )
          spend(ms)
      })
  }
  function charge(ms, kind = 'maintenance', key) {
    if (isPublic) return spend(ms)
    const id = randomUUID(),
      end = clock()
    tx(() => {
      sql("INSERT INTO activity VALUES(?,?,?,?,?,?,'settled')").run(
        id,
        key ? hash(String(key)) : id,
        kind,
        end - ms,
        end,
        ms,
      )
      spend(ms)
    })
  }
  function settle(id, ms, outcome) {
    if (
      sql("UPDATE attempts SET ms=?,outcome=? WHERE id=? AND outcome='active'").run(ms, outcome, id)
        .changes
    )
      spend(ms)
  }
  function interrupt(attempt) {
    settle(
      attempt.id,
      Math.max(0, Math.min(10000, clock() - attempt.start)),
      'interrupted · reserved ceiling',
    )
  }
  // Only the server holding .writer.sqlite can prove that no previous worker
  // can still commit. A standalone reader must respect a live lease.
  if (policy.exclusiveWriter)
    tx(() => {
      // An abrupt exit destroys the monotonic measurement. Do not charge
      // downtime or report a fictitious zero-duration success.
      if (!isPublic)
        sql("UPDATE activity SET state='interrupted',end=? WHERE state='active'").run(clock())
      for (const attempt of sql("SELECT id,start FROM attempts WHERE outcome='active'").all())
        interrupt(attempt)
    })
  if (isPublic)
    db.exec(
      "CREATE INDEX IF NOT EXISTS active_leases ON attempts(run,until) WHERE outcome='active'",
    )
  function claim(r) {
    const pos = r.steps.length
    const latest = get(r.id)
    if (!latest || latest.steps.length !== pos || !['queued', 'waiting'].includes(latest.status))
      return
    const pending = sql("SELECT * FROM attempts WHERE run=? AND step=? AND outcome='active'").get(
      r.id,
      pos,
    )
    if (pending && pending.until > clock()) return
    if (pending) {
      interrupt(pending)
      return 'recheck'
    }
    if (
      sql(
        "SELECT count(*) n FROM attempts WHERE run=? AND step=? AND outcome IN ('failed','expired','interrupted · reserved ceiling')",
      ).get(r.id, pos).n >= 3
    ) {
      r.status = 'stopped'
      r.reason = 'Attempt limit reached'
      save(r)
      if (isPublic) policy.notify?.('stopped', r.id)
      return
    }
    const id = randomUUID()
    sql("INSERT INTO attempts VALUES(?,?,?,?,?,0,'active')").run(
      id,
      r.id,
      pos,
      clock(),
      clock() + 30000,
    )
    return id
  }
  function save(r, owner = '') {
    if (r.plan.study) r.study = compileStudy(r)
    return tx(() => {
      db.prepare(
        'INSERT INTO runs VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET record=excluded.record,updated=excluded.updated',
      ).run(r.id, JSON.stringify(r), owner, clock())
      db.prepare('DELETE FROM library WHERE id=?').run(r.id)
      indexRecord(r)
      if (safety(r)) {
        knowledge.remove(r.id)
        retrieval?.remove(r.id)
        ledger?.revoke(r.id)
        return r
      }
      if (r.status === 'complete') knowledge.index(r)
      if (r.status !== 'complete') knowledge.dated?.track(r)
      archive.bind(r)
      archive.index(r)
      archive.finish(r)
      graph?.index(r)
      if (!retrieval?.plan(r.id)) ledger?.ingest(r)
      if (retrieval && ['complete', 'failed', 'stopped'].includes(r.status)) {
        const start = performance.now()
        retrieval.index(r)
        const elapsed = Math.floor(performance.now() - start)
        if (elapsed) charge(elapsed, 'index', r.id)
      }
      return r
    })
  }
  function create(input, owner = '', model = null, history = null, review = null, request = null) {
    guard([input, model, history, review])
    // A question can stand alone. Preserve older plans verbatim during replay.
    const plan = { ...input.plan, brief: true }
    if (plan.method === 'evidence' && !input.sources?.length) plan.search = null
    const d = directive(history ? input : { ...input, plan })
    if (
      !isPublic &&
      archive
        .originals(history || d)
        .some((s) => sql('SELECT 1 FROM denied WHERE digest=?').get(s.sha256))
    )
      throw Error('This source was withdrawn from the local archive.')
    if (history)
      requireThat(
        history.steps.every(
          (s) =>
            s.usage &&
            Object.keys(s.usage).every((k) => ['kernel', 'ms', 'wallMs', 'peakKiB'].includes(k)),
        ),
        'Missing or invalid resource usage',
      )
    let collection = null,
      retry = null
    if (isPublic) {
      requireThat(
        !history &&
          input.parent == null &&
          input.revisionOf == null &&
          !input.recall &&
          !input.draft &&
          !model &&
          !review &&
          (d.plan.method !== 'coverage' ||
            (d.sources.length === 1 && d.sources[0].kind !== 'Correction')),
        'Use the private Studio for extensions.',
      )
      requireThat(
        !d.plan.study &&
          d.plan.method !== 'figure' &&
          !d.sources.some((s) => s.kind === 'Plot region'),
        'Use the private Studio for visual policy trials.',
      )
      requireThat(
        input.consent === true && d.plan.mode === 'once' && d.plan.max <= 6 && d.plan.seconds <= 60,
        'Confirm public reuse and the demo limits.',
      )
      requireThat(
        !/(?:[\w.+-]+@[\w.-]+\.\w+|(?:password|secret|token|api.?key)\s*[:=]|sk-[\w-]{12,}|https?:\/\/|BEGIN .*PRIVATE KEY)/i.test(
          JSON.stringify(d),
        ),
        'Remove links, identifiers and secrets. Use local mode for restricted data.',
      )
      if (d.plan.method === 'evidence')
        requireThat(
          d.sources.every((s) => s.text.trim()),
          'Remove empty extracts before publishing.',
        )
      requireThat(!input.ticket || /^[a-f0-9-]{36}$/.test(input.ticket), 'Bad request ticket.')
      retry = input.ticket
        ? hash(input.ticket + hash(JSON.stringify([d, input.parent ?? null])))
        : null
      const prior =
        retry && sql('SELECT run FROM publications WHERE owner=? AND retry=?').get(owner, retry)
      if (prior && visible(prior.run) && get(prior.run)) return get(prior.run)
      collection = collectionKey(owner, d)
      const seen = receipt(owner)
      requireThat(
        collection ? !sql('SELECT 1 FROM publications WHERE collection=?').get(collection) : !seen,
        'This session has used its public Exploration.',
      )
      requireThat(
        !policy.paused?.() &&
          (!policy.capacity ||
            (policy.capacity() > 0 &&
              sql(
                "SELECT coalesce(sum(length(CAST(record AS BLOB))),0) n FROM runs WHERE json_extract(record,'$.status') IN ('queued','waiting')",
              ).get().n +
                Buffer.byteLength(JSON.stringify(d)) <
                8 * 1024 * 1024)) &&
          sql('SELECT count(*) n FROM receipts WHERE created>?').get(clock() - 60000).n < 12 &&
          sql(
            "SELECT count(*) n FROM runs WHERE json_extract(record,'$.status') IN ('queued','waiting')",
          ).get().n < 4 &&
          sql('SELECT count(*) n FROM receipts').get().n < 1000 &&
          (sql('PRAGMA page_count').get().page_count -
            sql('PRAGMA freelist_count').get().freelist_count) *
            sql('PRAGMA page_size').get().page_size <
            512 * 1024 * 1024 &&
          !eligible('once'),
        'The demo is busy. Try later.',
      )
    }
    if (history) {
      const prior = sql("SELECT id FROM runs WHERE json_extract(record,'$.imported.sha256')=?").get(
        hash(JSON.stringify(history)),
      )
      if (prior) return get(prior.id)
    }
    for (const s of d.sources) {
      const path = join(dir, s.sha256)
      if (!fs.existsSync(path)) fs.writeFileSync(path, s.text)
    }
    const parent = input.parent
    const linked = typeof parent === 'string' && /^[a-f0-9-]{36}$/.test(parent) ? parent : null
    const previous =
      d.plan.method === 'discovery' &&
      db
        .prepare(
          "SELECT 1 FROM runs WHERE json_extract(record,'$.plan.method')='discovery' AND json_extract(record,'$.steps[0].artifact.design.type')=? AND json_array_length(record,'$.steps')>=3 LIMIT 1",
        )
        .get(d.sources[0].text.startsWith('Packing') ? 'packing' : 'timing')
    const r = {
      id: randomUUID(),
      ...(previous || (history && d.plan.method === 'discovery') ? { repeatStudy: true } : {}),
      created: new Date(clock()).toISOString(),
      revision,
      environment: {
        ...(policy.edition ? { edition: policy.edition } : {}),
        node: process.version,
        arch: process.arch,
        platform: process.platform,
        kernel,
      },
      visibility: isPublic ? 'public' : 'local',
      parent: linked,
      ...d,
      model:
        (history?.model?.spec || history?.model?.inherited) &&
        !history.model.unavailable &&
        !isPublic
          ? {
              inherited: history.model.inherited || history.id,
              ...(history.model.reading
                ? { task: 'intake', verdict: 'accepted', reading: history.model.reading }
                : {}),
            }
          : model,
      imported: history
        ? {
            id: history.id,
            format: pack(history).format,
            ...(history.environment?.edition ? { edition: history.environment.edition } : {}),
            visibility: history.visibility,
            revision: history.revision,
            sha256: hash(JSON.stringify(history)),
            observations: history.steps.length,
          }
        : null,
      steps: history?.steps || [],
      status: history ? (history.status === 'complete' ? 'complete' : 'paused') : 'queued',
    }
    if (history?.assembly) r.assembly = history.assembly
    if (history?.series) r.series = history.series
    if (history?.lineage) r.lineage = history.lineage
    return tx(() => {
      if (isPublic) {
        sql(
          'INSERT INTO publications(run,owner,created,retry,collection,last_activity) VALUES(?,?,?,?,?,?)',
        ).run(r.id, owner, clock(), retry, collection, clock())
        sql('INSERT INTO receipts(owner,run,created) VALUES(?,?,?)').run(owner, r.id, clock())
      }
      if (request)
        sql('INSERT INTO requests(ticket,fingerprint,run) VALUES(?,?,?)').run(
          request.key,
          request.fingerprint,
          r.id,
        )
      if (review) retrieval.bind(r.id, review)
      else retrieval?.admit(r)
      archive.initial(r)
      guard(r)
      r.accepted = accepted(r)
      return save(r, owner)
    })
  }
  function list(q = '', offset = 0, limit = 100) {
    // Quote each public keyword as data. Punctuation (including possessives)
    // and intervening words shouldn't make a publication impossible to find.
    const keywords = isPublic && q ? q.match(/[\p{L}\p{N}]+/gu) : null
    const match = keywords
      ? keywords.map((word) => '"' + word + '"').join(' AND ') + '*'
      : q && '"' + q.replaceAll('"', '""') + '"*'
    const sql = `SELECT runs.id,question,summary,json_extract(record,'$.status') status,updated,json_extract(record,'$.parent') parent FROM runs JOIN library ON runs.id=library.id `
    return db
      .prepare(
        sql +
          "WHERE NOT EXISTS (SELECT 1 FROM coverage WHERE run=runs.id AND status='failed') " +
          (isPublic
            ? 'AND EXISTS (SELECT 1 FROM publications p WHERE p.run=runs.id AND p.last_activity>?) '
            : '') +
          (q ? 'AND library MATCH ? ' : '') +
          'ORDER BY updated DESC,runs.id DESC LIMIT ? OFFSET ?',
      )
      .all(...(isPublic ? [clock() - idleWindow] : []), ...(q ? [match] : []), limit, offset)
  }
  const owns = (id, owner) =>
    !isPublic || db.prepare('SELECT owner FROM runs WHERE id=?').get(id)?.owner === owner
  function control(id, action, owner) {
    const r = get(id)
    requireThat(
      r &&
        owns(id, owner) &&
        !r.imported &&
        (!isPublic || action === 'stop') &&
        (!r.accepted || JSON.stringify(accepted(r)) === JSON.stringify(r.accepted)) &&
        {
          pause: ['queued', 'waiting'],
          resume: ['paused', 'failed'],
          stop: ['queued', 'waiting', 'paused'],
        }[action]?.includes(r.status),
      'This action is unavailable.',
    )
    if (
      archive.work(id) &&
      archive.status(id).state !== { pause: 'paused', resume: 'running', stop: 'stopped' }[action]
    )
      archive.control(id, action)
    pool?.stop(id)
    outstanding.get(id)?.abort()
    r.status = { pause: 'paused', resume: 'queued', stop: 'stopped' }[action]
    delete r.reason
    return save(r)
  }
  function directiveControl(id, action) {
    return tx(() => {
      const active = archive.control(id, action)
      if (active) {
        const state = get(active).status
        if (
          (action === 'resume' && ['paused', 'failed'].includes(state)) ||
          (action !== 'resume' && ['queued', 'waiting', 'paused'].includes(state))
        )
          control(active, action)
      }
      return archive.status(id)
    })
  }
  async function backfill() {
    if (isPublic || remaining() <= 0 || eligible('once')) return false
    const id = archive.pending() || graph?.pending()
    if (!id) return false
    const started = performance.now()
    const original = sql('SELECT record FROM runs WHERE id=?').get(id)?.record
    try {
      const r = JSON.parse(original)
      requireThat(r.id === id)
      guard(r)
      await worker('verify', pack(r))
      tx(() => {
        if (sql('SELECT record FROM runs WHERE id=?').get(id)?.record !== original) return
        archive.index(r, true)
        graph?.index(r)
        if (
          r.status === 'complete' &&
          r.plan.mode !== 'once' &&
          !r.imported &&
          !archive.work(r.id)
        ) {
          archive.bind(r)
          archive.finish(r)
          if (archive.work(r.id)) archive.control(r.id, 'pause')
        }
        if (r.status === 'complete') knowledge.index(r)
      })
    } catch {
      tx(() => {
        if (sql('SELECT record FROM runs WHERE id=?').get(id)?.record !== original) return
        knowledge.remove(id)
        retrieval?.remove(id)
        archive.exclude(id)
      })
    } finally {
      charge(Math.ceil(performance.now() - started), 'backfill', id)
    }
    return true
  }
  let busy = 0
  async function tick() {
    if (busy >= Math.min(width, policy.capacity?.() ?? width)) return
    busy++
    let running
    try {
      const found = db
        .prepare(
          "SELECT id FROM runs WHERE (json_extract(record,'$.status') ='queued' OR (json_extract(record,'$.status')='waiting' AND updated<?)) AND NOT EXISTS (SELECT 1 FROM attempts WHERE run=runs.id AND outcome='active' AND until>?) ORDER BY updated,rowid LIMIT 1",
        )
        .get(clock() - 15000, clock())
      if (!found) {
        if (!isPublic && !eligible('once') && remaining() > 0) {
          const started = performance.now()
          if (await backfill()) return true
          if (retrieval && tx(() => knowledge.seed() || retrieval.seed())) {
            charge(Math.ceil(performance.now() - started), 'seed')
            return true
          }
          if (tx(() => archive.schedule(save, eligible))) {
            charge(Math.ceil(performance.now() - started), 'schedule')
            return true
          }
        }
        if (
          isPublic ||
          !knowledge.due() ||
          pressure(dir, process.platform === 'darwin' ? 'idle' : 'once')
        )
          return
        const day = new Date(clock()).toISOString().slice(0, 10)
        const spent = db.prepare('SELECT ms FROM usage WHERE day=?').get(day)?.ms || 0
        if (spent < (+process.env.OE_DAILY_SECONDS || 900) * 1000) {
          const t = performance.now()
          if (knowledge.maintain()) charge(Math.ceil(performance.now() - t), 'maintenance')
        }
        return
      }
      const r = get(found.id),
        day = new Date(clock()).toISOString().slice(0, 10)
      if (safety(r)) {
        pool?.stop(r.id)
        sql(
          "UPDATE runs SET record=json_set(record,'$.status','stopped','$.reason','Safety review required') WHERE id=?",
        ).run(r.id)
        ledger?.revoke(r.id)
        return true
      }
      const elapsed = db.prepare('SELECT ms FROM usage WHERE day=?').get(day)?.ms || 0
      if (
        r.imported ||
        (r.accepted && JSON.stringify(accepted(r)) !== JSON.stringify(r.accepted)) ||
        (isPublic &&
          (r.plan.mode !== 'once' ||
            r.plan.seconds > 60 ||
            clock() - Date.parse(r.created) >= r.plan.seconds * 1000 ||
            eligible('once')))
      ) {
        r.status = 'stopped'
        r.reason = 'Scope, storage or time limit reached'
        save(r)
        if (isPublic) policy.notify?.('stopped', r.id)
        return true
      }
      const reason =
        eligible(r.plan.mode) ||
        (!isPublic && elapsed >= (+process.env.OE_DAILY_SECONDS || 900) * 1000
          ? 'Daily limit reached'
          : '')
      if (reason) {
        r.status = 'waiting'
        r.reason = reason
        save(r)
        return true
      }
      const used = sql('SELECT coalesce(sum(ms),0) ms FROM attempts WHERE run=?').get(r.id).ms
      const reused = retrieval?.plan(r.id)
      const left =
        r.plan.seconds * 1000 -
        Math.max(
          used,
          r.steps.reduce((a, s) => a + s.usage.wallMs, 0),
        ) -
        (r.model?.ms || 0) -
        Math.ceil(reused?.ms || 0)
      const directiveInfo = archive.status(r.id)
      const directiveBudget = directiveInfo
        ? directiveInfo.settings.totalSeconds * 1000 -
          sql(
            'SELECT coalesce(sum(ms),0) ms FROM attempts JOIN work ON attempts.run=work.id WHERE root=?',
          ).get(directiveInfo.root).ms -
          (r.plan.study ? get(directiveInfo.root)?.model?.ms || 0 : 0)
        : Infinity
      const budget = Math.min(
        left,
        directiveBudget,
        isPublic ? Date.parse(r.created) + r.plan.seconds * 1000 - clock() : remaining(),
      )
      // Leave the mandatory reproduction and packaging margin intact even
      // on the last computation or a recovered lease.
      const workBudget = r.plan.study
        ? budget - allowance(r, budget).final
        : isPublic
          ? budget - 750
          : budget
      if (workBudget <= 0) {
        r.status = 'stopped'
        r.reason = 'Time budget reached'
        save(r)
        return true
      }
      const attempt = tx(() => claim(r))
      if (attempt === 'recheck') return true
      if (!attempt) return
      running = r.id
      const controller = new AbortController()
      outstanding.set(r.id, controller)
      const start = performance.now()
      try {
        const level =
          !isPublic && kernel && r.plan.method === 'packing' ? await accelerated(r) : null
        const step = level
          ? {
              ...observe(r, level),
              usage: { ms: +(performance.now() - start).toFixed(3), peakKiB: null },
            }
          : r.plan.method === 'discovery' &&
              (r.steps.length === 1 ||
                (r.steps.length === 4 && r.steps[0].artifact.design.type === 'packing'))
            ? await worker(
                'forecast',
                forecastInput(r, new Date().toISOString()),
                workBudget,
                controller.signal,
              )
            : pool
              ? await pool.run(r, workBudget)
              : await worker('step', r, workBudget, controller.signal)
        guard(step)
        metrics.steps++
        metrics.workerMs += Math.round(performance.now() - start)
        metrics.highKiB = Math.max(metrics.highKiB, step.usage?.peakKiB || 0)
        if (isPublic && r.steps.length === 0)
          r.waitMs = Math.max(
            0,
            clock() - Date.parse(r.created) - Math.round(performance.now() - start),
          )
        step.usage.kernel = !isPublic && kernel && r.plan.method === 'packing' ? kernel.name : null
        step.usage.wallMs = Math.round(performance.now() - start)
        r.steps.push(step)
        if (step.done && (r.assembly || r.lineage || r.problem)) {
          r.status = 'complete'
          if (!r.imported && (r.assembly || r.lineage)) archive.checkRefs(r)
          const verification = performance.now()
          if (r.plan.study) r.study = compileStudy(r)
          const remainingMs = budget - (performance.now() - start)
          if ((isPublic || r.plan.study) && remainingMs <= 0)
            throw Error('Verification reserve exhausted')
          await worker(
            'verify',
            pack(r),
            isPublic ? remainingMs - 100 : remainingMs,
            controller.signal,
          )
          metrics.verifyMs += Math.round(performance.now() - verification)
          if (r.model?.policy === 'glimmer/2')
            r.model.verificationMs = Math.ceil(performance.now() - verification)
          step.usage.wallMs = Math.ceil(performance.now() - start)
        }
        if (step.done) guard(pack(r))
        const committing = performance.now()
        tx(() => {
          const latest = get(r.id)
          if (
            sql("SELECT 1 FROM attempts WHERE id=? AND outcome='active' AND until<=?").get(
              attempt,
              clock(),
            )
          ) {
            metrics.expired++
            settle(attempt, step.usage.wallMs, 'expired')
            return
          }
          if (
            !latest ||
            latest.status === 'stopped' ||
            latest.status === 'paused' ||
            latest.steps.length !== r.steps.length - 1 ||
            !sql("SELECT 1 FROM attempts WHERE id=? AND outcome='active'").get(attempt)
          ) {
            settle(attempt, step.usage.wallMs, 'cancelled')
            return
          }
          if (step.done && !r.imported && (r.assembly || r.lineage)) archive.checkRefs(r)
          const interrupted = eligible(r.plan.mode)
          if (interrupted) {
            settle(attempt, Math.ceil(performance.now() - start), 'suspended')
            latest.status = 'waiting'
            latest.reason = interrupted
            save(latest)
            return
          }
          if (retrieval?.plan(r.id)?.current === false || archive.stale(r)) {
            settle(attempt, step.usage.wallMs, 'stale')
            latest.status = 'stopped'
            latest.reason = 'Obsolete evidence'
            save(latest)
            return
          }
          if (isPublic && clock() - Date.parse(r.created) > r.plan.seconds * 1000)
            throw Error('Public deadline exceeded')
          settle(attempt, step.usage.wallMs, 'committed')
          delete r.reason
          r.status = step.done ? 'complete' : 'queued'
          save(r)
        })
        metrics.commitMs += Math.round(performance.now() - committing)
        policy.committed?.(r.status)
      } catch (e) {
        pool?.stop(r.id)
        tx(() => {
          const spent = Math.ceil(performance.now() - start)
          if (!sql("SELECT 1 FROM attempts WHERE id=? AND outcome='active'").get(attempt)) return
          settle(attempt, spent, 'failed')
          const latest = get(r.id)
          if (!latest || !['queued', 'waiting'].includes(latest.status)) return
          const timedOut =
            spent >= left ||
            (isPublic && clock() - Date.parse(latest.created) >= latest.plan.seconds * 1000)
          if (isPublic && !timedOut && e.code === 'OE_WORKER_EXIT') {
            const failures = sql(`SELECT count(*) n FROM attempts
              WHERE run=? AND step=? AND outcome='failed'`).get(latest.id, latest.steps.length).n
            if (failures === 1) {
              latest.status = 'queued'
              latest.reason = 'A check was interrupted. Retrying from the last saved step.'
              save(latest)
              return
            }
          }
          latest.status = timedOut ? 'stopped' : 'failed'
          latest.reason = e.safety
            ? 'Stopped for safety review.'
            : latest.status === 'stopped'
              ? 'Time budget reached'
              : isPublic
                ? 'The worker could not finish this test.'
                : e.message
          save(latest)
        })
        if (isPublic && policy.notify) {
          const status = get(r.id)?.status
          if (status === 'failed' || status === 'stopped' || status === 'queued')
            policy.notify(status === 'queued' ? 'retry' : status, r.id)
        }
      }
      return true
    } finally {
      busy--
      if (running) outstanding.delete(running)
    }
  }
  function remaining() {
    return Math.max(
      0,
      (+process.env.OE_DAILY_SECONDS || 900) * 1000 -
        (sql('SELECT ms FROM usage WHERE day=?').get(new Date(clock()).toISOString().slice(0, 10))
          ?.ms || 0),
    )
  }
  return {
    archive,
    graph,
    retrieval,
    dated: (options) => tx(() => knowledge.dated?.inspect(options) ?? null),
    search: (q, options) => tx(() => retrieval.search(q, options)),
    excludeSpan: (id) =>
      tx(() => {
        const refs = sql(
          'SELECT DISTINCT run FROM memory_spans WHERE digest=(SELECT digest FROM memory_spans WHERE id=?)',
        ).all(id)
        for (const x of sql(
          'SELECT DISTINCT e.scope FROM edition_refs e JOIN occurrence o ON e.handle=o.id JOIN content_versions v ON o.version=v.id WHERE v.digest=(SELECT digest FROM memory_spans WHERE id=?)',
        ).all(id))
          knowledge.dated.invalidate(x.scope)
        retrieval.exclude(id)
        for (const ref of refs) ledger?.revoke(ref.run)
      }),
    rebuildMemory: (suspend = false) => tx(() => retrieval?.reset(suspend)),
    seedMemory: () => tx(() => retrieval?.seed()),
    lessons: ledger,
    pressure: eligible,
    seedLessons() {
      if (!ledger) return
      for (const { id } of sql(
        'SELECT id FROM runs LEFT JOIN dispositions ON runs.id=dispositions.run WHERE dispositions.run IS NULL AND NOT EXISTS(SELECT 1 FROM memory_plans p WHERE p.run=runs.id) LIMIT 30',
      ).all()) {
        try {
          ledger.ingest(get(id))
        } catch {}
      }
    },
    directiveControl,
    create,
    knowledge,
    remaining,
    backfill,
    charge,
    beginActivity,
    get: (id) => (visible(id) ? get(id) : null),
    control,
    list,
    page(q, offset) {
      const rows = list(q, offset, 101)
      return { items: rows.slice(0, 100).filter((row) => !safety(row)), more: rows.length > 100 }
    },
    rebuildPublic,
    tick,
    owns,
    receipt,
    prior(key) {
      return sql('SELECT fingerprint,run FROM requests WHERE ticket=?').get(key)
    },
    activity,
    report(id) {
      requireThat(isPublic && visible(id) && get(id), 'Publication unavailable.')
      return (
        sql('UPDATE publications SET reports=1 WHERE run=? AND reports=0').run(id).changes === 1 &&
        activity(id)
      )
    },
    expire() {
      if (!isPublic) return
      const now = clock()
      sql('DELETE FROM receipts WHERE created<=?').run(now - 86400000)
      for (const { run } of sql('SELECT run FROM publications WHERE last_activity<=?').all(
        now - idleWindow,
      ))
        this.remove(run)
    },
    stats() {
      const q = sql(
        "SELECT count(*) n,min(updated) oldest FROM runs WHERE json_extract(record,'$.status') IN ('queued','waiting')",
      ).get()
      return { ...metrics, busy, queued: q.n, oldestMs: q.n ? Math.max(0, clock() - q.oldest) : 0 }
    },
    trim() {
      pool?.trim()
    },
    close: () => {
      pool?.close()
      db.close()
    },
    remove(id, withdraw = false) {
      return tx(() => {
        pool?.stop(id)
        outstanding.get(id)?.abort()
        const origin = get(id)
        if (!origin) return
        const withdrawn = withdraw
          ? (origin.intake ? [origin.intake] : origin.sources).map((s) => s.sha256)
          : []
        const ids = sql(
          'WITH RECURSIVE affected(id) AS (VALUES(?) UNION SELECT run FROM source_uses WHERE digest IN (SELECT value FROM json_each(?)) UNION SELECT run FROM dependencies JOIN affected ON source=affected.id UNION SELECT work.id FROM work JOIN affected ON root=affected.id) SELECT id FROM affected',
        ).all(id, JSON.stringify(withdrawn))
        const hashes = new Set()
        for (const row of ids) {
          const r = get(row.id)
          if (!r) continue
          for (const s of [...r.sources, ...(r.intake ? [r.intake] : [])]) hashes.add(s.sha256)
          const w = archive.work(r.id)
          if (w && w.root !== r.id) {
            sql('DELETE FROM decisions WHERE root=?').run(w.root)
            sql(
              "UPDATE standing SET state='paused',current=NULL,reason='Input withdrawn. Review needed.' WHERE root=?",
            ).run(w.root)
          }
          if (withdraw && r.id === id)
            for (const s of r.intake ? [r.intake] : r.sources)
              sql('INSERT OR IGNORE INTO denied VALUES(?)').run(s.sha256)
          if (isPublic)
            sql('UPDATE publications SET reports=0,retry=NULL,last_activity=NULL WHERE run=?').run(
              r.id,
            )
          archive.clearIndex(r.id)
          ledger?.revoke(r.id, true)
          graph?.remove(r.id)
          knowledge.remove(r.id)
          retrieval?.remove(r.id)
          for (const q of [
            'DELETE FROM source_uses WHERE run=?',
            'DELETE FROM standing WHERE root=?',
            'DELETE FROM decisions WHERE root=?',
            'DELETE FROM attempts WHERE run=?',
            'DELETE FROM work WHERE id=?',
            'DELETE FROM dependencies WHERE run=?',
            'DELETE FROM library WHERE id=?',
            'DELETE FROM runs WHERE id=?',
          ])
            sql(q).run(r.id)
        }
        for (const hash of hashes)
          if (!sql('SELECT 1 FROM runs WHERE instr(record,?) LIMIT 1').get(hash))
            fs.rmSync(join(dir, hash), { force: true })
      })
    },
  }
}
