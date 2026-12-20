import { guard, safety } from '../web/safety.js'
import { lookupTerms } from './library.mjs'
// The private index and trial prefixes never form part of a portable record.
import { createHash } from 'node:crypto'
import { digest, embed, dot, words, layout, logits, winner, study, qualify } from './cartridge.mjs'
import { combine } from './ranking.mjs'
import { choose } from './uct.mjs'
import { discover, calculate } from './research.mjs'
const hash = (s) => createHash('sha256').update(s).digest('hex')
const ids = (s) => [...new Set(s.match(/\b[A-Z]{1,8}\d[\dA-Z-]{0,12}\b/g) || [])]
const objection =
  /\b(except|unless|missing|invalid|only|never|not|correction|detached|disconnected|obsolete|replaces|outage|excluded|failed)\b/i
function role(text) {
  if (/^Dataset,Window,Row,/i.test(text)) return 'table'
  if (/\b(meter|sensor|station|reader|probe|logger|gauge|device)\s+[A-Z]+\d/i.test(text))
    return 'site'
  if (/^[A-Z]+\d[\w-]* .*\b(register|records|totals|readings|archive|dataset|data)\b/.test(text))
    return 'register'
  if (/^[A-Z]+\d[\w-]* (quality|coverage|status) (codes|flags)/.test(text)) return 'link'
  if (/^[A-Z]+\d[\w-]* .*Edition \d+\./.test(text))
    return objection.test(text) ? 'correction' : 'rule'
  return objection.test(text) ? 'objection' : 'observation'
}
const structured = new Set(['site', 'register', 'table', 'link', 'rule', 'correction'])
function spans(s) {
  const lines = s.text.split(/\r?\n/)
  if (/^Dataset,Window,Row,/i.test(s.text)) return [{ start: 1, end: lines.length, text: s.text }]
  const rows = []
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i].trim()
    if (!text) continue
    const prev = rows.at(-1)
    if (
      prev &&
      prev.text.length + text.length < 900 &&
      role(text) === 'observation' &&
      role(prev.text) === 'observation' &&
      !ids(text).length &&
      !ids(prev.text).length
    ) {
      prev.text += '\n' + text
      prev.end = i + 1
    } else rows.push({ start: i + 1, end: i + 1, text })
  }
  return rows
}
import { replaces } from './outlook.mjs'
export function archiveSearch(db, get, ledger) {
  const sql = (q) => db.prepare(q)
  db.exec(`CREATE TABLE IF NOT EXISTS memory_format(signature TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS memory_meta (v INTEGER PRIMARY KEY, epoch INTEGER);
 INSERT OR IGNORE INTO memory_meta VALUES(1,0);
 CREATE TABLE IF NOT EXISTS memory_suspended (id INTEGER PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS memory_arrivals(run TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS memory_docs (run TEXT PRIMARY KEY,stamp TEXT);
 CREATE TABLE IF NOT EXISTS memory_spans(id TEXT PRIMARY KEY,run TEXT,pos INTEGER,start INTEGER,stop INTEGER,digest TEXT,role TEXT,family TEXT,metadata TEXT,vector BLOB);
 CREATE INDEX IF NOT EXISTS memory_run ON memory_spans(run);
 CREATE VIRTUAL TABLE IF NOT EXISTS memory_words USING fts5(body,id UNINDEXED);
 CREATE TABLE IF NOT EXISTS memory_keys(term TEXT,id TEXT,PRIMARY KEY(term,id));
 CREATE INDEX IF NOT EXISTS memory_reverse ON memory_keys(id);
 CREATE TABLE IF NOT EXISTS memory_block(digest TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS memory_plans(run TEXT PRIMARY KEY,epoch INTEGER,trace TEXT);
 CREATE TABLE IF NOT EXISTS memory_cache(key TEXT PRIMARY KEY,stamp INTEGER,visits INTEGER,body TEXT);
 CREATE TABLE IF NOT EXISTS memory_builds(key TEXT PRIMARY KEY,stamp INTEGER,epoch INTEGER,state TEXT,inputs TEXT,artifact TEXT,checksum TEXT);
 `)
  const disabled = () => !!sql('SELECT 1 FROM memory_suspended').get()
  const epoch = () => sql('SELECT epoch FROM memory_meta WHERE v=1').get().epoch
  // New inputs invalidate result paths globally. Only carry an immutable prefix
  // through an unrelated append when its complete identifier set is disjoint.
  function bump(changes) {
    db.exec('UPDATE memory_meta SET epoch=epoch+1; DELETE FROM memory_cache')
    sql('DELETE FROM memory_builds WHERE epoch!=?').run(epoch() - 1)
    if (!changes?.size) {
      db.exec('DELETE FROM memory_builds')
      return
    }
    for (const row of sql('SELECT key,inputs,state FROM memory_builds').all()) {
      const terms = sql(
        'SELECT DISTINCT term FROM memory_keys WHERE id IN (SELECT value FROM json_each(?))',
      ).all(row.inputs)
      if (row.state !== 'trial' || !terms.length || terms.some((x) => changes.has(x.term))) {
        sql('DELETE FROM memory_builds WHERE key=?').run(row.key)
      } else sql('UPDATE memory_builds SET epoch=? WHERE key=?').run(epoch(), row.key)
    }
  }
  function erase(id) {
    sql('DELETE FROM memory_words WHERE id IN (SELECT id FROM memory_spans WHERE run=?)').run(id)
    sql('DELETE FROM memory_keys WHERE id IN (SELECT id FROM memory_spans WHERE run=?)').run(id)
    sql('DELETE FROM memory_spans WHERE run=?').run(id)
    sql('DELETE FROM memory_docs WHERE run=?').run(id)
  }
  function remove(id) {
    sql('DELETE FROM memory_arrivals WHERE run=?').run(id)
    erase(id)
    sql('DELETE FROM memory_plans WHERE run=?').run(id)
    bump()
  }
  function denied(d) {
    return !!sql(
      'SELECT 1 FROM denied WHERE digest=? UNION SELECT 1 FROM memory_block WHERE digest=?',
    ).get(d, d)
  }
  function admit(r) {
    if (disabled() || r.parent || r.imported || r.lineage || r.assembly || plan(r.id)) return
    const corrections = r.sources.filter(
      (x) => x.kind === 'Correction' || role(x.text) === 'correction',
    )
    if (!corrections.length) return
    sql('INSERT OR IGNORE INTO memory_arrivals VALUES(?)').run(r.id)
    bump(new Set(corrections.flatMap((s) => ids(s.text))))
  }
  function index(r) {
    if (disabled()) return
    if (!['complete', 'failed', 'stopped'].includes(r.status)) return
    sql('DELETE FROM memory_arrivals WHERE run=?').run(r.id)
    const stamp = digest([r.revision, r.status, r.sources.map((s) => s.sha256)])
    if (sql('SELECT stamp FROM memory_docs WHERE run=?').get(r.id)?.stamp === stamp) return
    erase(r.id)
    sql('INSERT INTO memory_docs VALUES(?,?)').run(r.id, stamp)
    if (
      safety(r) ||
      r.visibility !== 'local' ||
      r.imported ||
      r.parent ||
      r.lineage ||
      r.assembly ||
      r.problem?.proposal?.goal === 'induce' ||
      plan(r.id)
    )
      return
    if (
      r.status === 'complete' &&
      r.plan.study &&
      r.plan.method === 'outlook' &&
      r.sources[0].kind === 'Correction'
    ) {
      const s = r.sources[0],
        target = s.locator.match(/^Series revision ([a-f0-9]{64})$/)?.[1]
      const old =
        target && sql('SELECT run,pos FROM memory_spans WHERE digest=? LIMIT 1').get(target)
      if (old && replaces(get(old.run)?.sources[old.pos], s)) {
        sql('INSERT OR IGNORE INTO memory_block VALUES(?)').run(target)
        ledger?.revoke(old.run)
        bump()
      }
    }
    let inserted = 0
    const changes = new Set()
    for (const [pos, s] of r.sources.entries()) {
      if (
        denied(s.sha256) ||
        /Prior computation|Derived|Model inference|Plot region|Generated summary/i.test(s.kind) ||
        hash(s.text) !== s.sha256
      )
        continue
      const parts = spans(s)
      if (parts.length > 512) {
        bump()
        sql('UPDATE memory_docs SET stamp=? WHERE run=?').run('overflow:' + stamp, r.id)
        return
      }
      for (const { text, start, end } of parts) {
        const id = digest([r.id, r.revision, pos, s.sha256, start, end])
        const kind = role(text),
          keys = ids(text)
        const family =
          structured.has(kind) || objection.test(text)
            ? digest(text)
            : digest(
                words(
                  text.replace(
                    /\b(?:copy|reprint|reposted|according to|from (?:the )?(?:release|clip|report))\b/gi,
                    '',
                  ),
                ).sort(),
              )
        for (const key of keys) changes.add(key)
        const meta = {
          origin: /transcript|speech/i.test(s.kind)
            ? 'transcript'
            : /ocr/i.test(s.kind)
              ? 'OCR'
              : /correction/i.test(s.kind)
                ? 'user correction'
                : 'submitted extract',
          source: s.label,
          locator: s.locator,
          kind: s.kind,
          revision: r.revision,
          acquired: r.created,
          access: 'local',
          rights: 'private review only',
          effective: null,
          supersedes: text.match(/Replaces edition (\d+)/)?.[1] || null,
          edition: text.match(/Edition (\d+)/)?.[1] || null,
          record: r.status,
        }
        sql('INSERT INTO memory_spans VALUES(?,?,?,?,?,?,?,?,?,?)').run(
          id,
          r.id,
          pos,
          start,
          end,
          s.sha256,
          kind,
          family,
          JSON.stringify(meta),
          Buffer.from(Float32Array.from(embed(text)).buffer),
        )
        sql('INSERT INTO memory_words VALUES(?,?)').run(text, id)
        for (const key of keys) sql('INSERT INTO memory_keys VALUES(?,?)').run(key, id)
        inserted++
      }
    }
    if (inserted) bump(changes)
  }
  function seed(limit = 8) {
    if (disabled()) return 0
    const batch = sql(
      "SELECT r.id FROM runs r JOIN coverage c ON r.id=c.run AND c.status='indexed' LEFT JOIN memory_docs d ON r.id=d.run WHERE d.run IS NULL AND json_extract(record,'$.status') IN ('complete','failed','stopped') LIMIT ?",
    ).all(limit)
    for (const { id } of batch) index(get(id))
    return batch.length
  }
  const plan = (run) => {
    const row = sql('SELECT * FROM memory_plans WHERE run=?').get(run)
    return row ? { ...JSON.parse(row.trace), current: row.epoch === epoch() } : null
  }
  const eligible = ` FROM memory_spans s JOIN coverage c ON s.run=c.run AND c.status='indexed'
 WHERE NOT EXISTS(SELECT 1 FROM denied WHERE digest=s.digest) AND NOT EXISTS(SELECT 1 FROM memory_block WHERE digest=s.digest)`
  function resolve(id) {
    const s = sql('SELECT s.*' + eligible + ' AND s.id=?').get(id)
    if (!s) throw Error('Evidence changed. Refresh the archive search.')
    const r = get(s.run),
      raw = r?.sources[s.pos]
    if (
      !raw ||
      r.imported ||
      r.visibility !== 'local' ||
      raw.sha256 !== s.digest ||
      hash(raw.text) !== s.digest
    )
      throw Error('Review the original source before reusing it.')
    const meta = JSON.parse(s.metadata)
    const text = raw.text
      .split(/\r?\n/)
      .slice(s.start - 1, s.stop)
      .join('\n')
      .trim()
    const locator = raw.locator.slice(0, 250) + ' · lines ' + s.start + '–' + s.stop
    return {
      id,
      run: s.run,
      role: s.role,
      family: s.family,
      digest: s.digest,
      meta,
      position: s.pos,
      start: s.start,
      end: s.stop,
      source: { label: raw.label, locator, kind: raw.kind, text },
    }
  }
  function rank(query, method = 'fusion') {
    const terms = lookupTerms(query).tokens
    if (!terms.length) return []
    const lexical = sql(
      'SELECT id FROM memory_words WHERE memory_words MATCH ? AND id IN (SELECT min(s.id)' +
        eligible +
        ' GROUP BY s.digest,s.start,s.stop) ORDER BY rank,id LIMIT 80',
    )
      .all(terms.map((x) => '"' + x + '"').join(' OR '))
      .map((x) => x.id)
    if (method === 'lexical') return lexical
    const v = embed(query)
    const dense = sql(
      'SELECT s.vector,min(s.id) id' +
        eligible +
        ' GROUP BY s.digest,s.start,s.stop ORDER BY id LIMIT 12001',
    ).all()
    if (dense.length > 12000) {
      if (method === 'dense') throw Error('Exact vector budget exceeded.')
      return lexical
    }
    const semantic = dense
      .map(({ id, vector }) => ({ id, score: dot(v, new Float32Array(vector.slice().buffer)) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 80)
      .map((x) => x.id)
    if (method === 'dense') return semantic
    return combine(lexical, semantic)
  }
  function checkedPath(row) {
    if (!row) return null
    try {
      const data = JSON.parse(row.body)
      if (data.key === row.key && data.epoch === epoch() && data.integrity === digest(data.result))
        return data.result
    } catch {}
    sql('DELETE FROM memory_cache WHERE key=?').run(row.key)
    return null
  }
  function search(
    question,
    {
      raw = false,
      strategy = 'auto',
      method = 'fusion',
      seed: random = 17,
      trial = false,
      ms = 1500,
    } = {},
  ) {
    if (disabled()) throw Error('Archive search disabled. Reindex to resume.')
    const start = performance.now(),
      deadline = start + Math.min(2000, ms)
    if (!question?.trim() || question.length > 2000 || ms < 5)
      throw Error('Enter a question within the available budget.')
    if (sql('SELECT 1 FROM memory_arrivals LIMIT 1').get())
      throw Error(
        'A new correction is awaiting review. Finish or stop that Exploration before searching.',
      )
    if (sql("SELECT 1 FROM memory_docs WHERE stamp LIKE 'overflow:%' LIMIT 1").get())
      throw Error('A source exceeds the span limit. Split or exclude it before reuse.')
    if (
      sql(
        "SELECT 1 FROM runs r LEFT JOIN coverage c ON r.id=c.run LEFT JOIN memory_docs d ON d.run=r.id WHERE (c.run IS NULL OR (c.status='indexed' AND d.run IS NULL)) AND json_extract(record,'$.status') IN ('complete','failed','stopped') LIMIT 1",
      ).get()
    )
      throw Error('Archive index is rebuilding. Retry when it finishes.')
    if (sql("SELECT 1 FROM coverage WHERE status='failed' LIMIT 1").get())
      throw Error('An archive record failed verification. Repair or remove it before searching.')
    const version = epoch(),
      key = digest([layout, version, question, method, strategy, random])
    const cached = !raw && checkedPath(sql('SELECT * FROM memory_cache WHERE key=?').get(key))
    const finish = (trace, hit) => {
      if (performance.now() >= deadline) throw Error('Search time exhausted. Narrow the question.')
      const items = trace.selected.map(resolve)
      if (trace.epoch !== epoch() || trace.key !== key || performance.now() >= deadline)
        throw Error('Search expired. Retry from the originals.')
      return { question, ...trace, items, hit, ms: performance.now() - start }
    }
    if (cached && !trial) {
      sql('UPDATE memory_cache SET visits=visits+1,stamp=? WHERE key=?').run(Date.now(), key)
      return finish(cached, true)
    }
    const ranked = rank(question, method),
      pool = new Map(),
      seen = new Set(),
      pending = []
    const open = (id, via = []) => {
      if (pool.has(id)) return
      if (pool.size >= 240 || performance.now() >= deadline)
        throw Error('Too many related records. Narrow the site or period.')
      const item = resolve(id),
        text = item.source.text
      const keys = ids(text)
      const unlock =
        item.role === 'site'
          ? [
              text.match(
                /(?:meter|sensor|station|reader|probe|logger|gauge|device)\s+([A-Z]+\d[\w-]*)/i,
              )?.[1],
            ].filter(Boolean)
          : item.role === 'register' || item.role === 'link'
            ? keys.slice(1, 2)
            : item.role === 'observation'
              ? keys.slice(0, 4)
              : []
      const obj = Object.assign(item, {
        unlock,
        via,
        cover: structured.has(item.role) || item.role === 'objection' ? [item.role] : [],
        rank: 1 / (1 + (ranked.indexOf(id) < 0 ? 100 : ranked.indexOf(id))),
        cost: text.length,
        objection: ['correction', 'objection'].includes(item.role),
      })
      pool.set(id, obj)
      pending.push(...unlock)
    }
    const terms = words(question).filter((x) => x.length >= 4)
    const anchors =
      question
        .match(/\b[A-Z][a-z]{2,}\b/g)
        ?.filter(
          (x) =>
            !/^(What|When|Which|After|Before|Does|Did|How|Has|Are|Was|Can|Would|Could|Show|Compare|Find|The|At|Is|Will|Should|Why|Have)$/.test(
              x,
            ),
        ) || []
    if (method === 'fusion') {
      // Structured roots survive a wall of duplicate, highly ranked headlines.
      for (const term of [...ids(question), ...anchors].slice(0, 8)) {
        const roots = sql(
          'SELECT min(s.id) id' +
            eligible +
            " AND s.role='site' AND s.id IN (SELECT id FROM memory_words WHERE memory_words MATCH ?) GROUP BY s.digest,s.start,s.stop ORDER BY id LIMIT 65",
        ).all('"' + term + '"')
        if (roots.length > 64) throw Error('Too many site records. Narrow the question.')
        for (const x of roots) open(x.id)
      }
    }
    for (const id of ranked.slice(0, 24)) {
      const obj = resolve(id),
        text = obj.source.text,
        ws = words(text)
      if (
        !terms.some((t) => ws.includes(t)) ||
        (anchors.length && !anchors.some((a) => ws.includes(a.toLowerCase())))
      )
        continue
      if (!structured.has(obj.role) || obj.role === 'site') open(id)
    }
    pending.push(...ids(question))
    while (pending.length) {
      const term = pending.shift()
      if (seen.has(term)) continue
      seen.add(term)
      if (seen.size > 64) throw Error('Too many distinct links. Narrow the search.')
      const matches = sql(
        'SELECT min(s.id) id' +
          eligible +
          ' AND s.id IN (SELECT id FROM memory_keys WHERE term=?) GROUP BY s.digest,s.start,s.stop ORDER BY id LIMIT 241',
      ).all(term)
      if (matches.length > 240) throw Error('Too many references. Narrow the question.')
      for (const x of matches) {
        const o = resolve(x.id),
          text = o.source.text
        if (o.role === 'site' || (o.role === 'observation' && !text.startsWith(term + ' ')))
          continue
        if (
          o.role === 'table'
            ? text.split('\n')[1]?.split(',')[0] !== term
            : !ids(text).includes(term)
        )
          continue
        open(x.id, ids(question).includes(term) ? [] : [term])
      }
    }
    // A detached lead can change a measurement even when it never names the instrument.
    // Reopen exceptions from the same original before dropping lexical distractors.
    for (const item of [...pool.values()]) {
      if (!structured.has(item.role)) continue
      const notes = sql(
        'SELECT s.id' + eligible + " AND s.digest=? AND s.role='objection' LIMIT 241",
      ).all(item.digest)
      for (const note of notes) open(note.id)
    }
    let actions = [...pool.values()]
    const sites = actions.filter((x) => x.role === 'site')
    if (sites.length) actions = actions.filter((x) => structured.has(x.role) || x.objection)
    const dedup = new Set()
    actions = actions
      .sort((a, b) => b.rank - a.rank)
      .filter((a) => !dedup.has(a.family) && dedup.add(a.family))
    let prefix = null
    if (trial && !raw) {
      for (const row of sql(
        "SELECT * FROM memory_builds WHERE state='trial' AND epoch=? ORDER BY stamp DESC LIMIT 4",
      ).all(version)) {
        if (
          digest([layout, row.inputs, row.artifact]) !== row.checksum ||
          digest([layout, row.inputs]) !== row.key
        )
          continue
        const refs = JSON.parse(row.inputs),
          saved = JSON.parse(row.artifact)
        if (refs.every((id) => pool.has(id)) && saved.qualification.usable) {
          const suggested = refs[winner(logits(embed(question), saved)) - 1]
          const target = actions.find((a) => a.id === suggested)
          if (target) target.rank += 0.2
          prefix = {
            version: row.key,
            model: layout.model,
            suggested: suggested || null,
            bytes: saved.bytes,
          }
          break
        }
      }
    }
    const path = [],
      trace = []
    let used = 0
    const competing =
      actions.filter((a) => a.role === 'site').length > 1 ||
      (actions.some((x) => x.objection) && actions.length > 6)
    const policy = strategy === 'auto' ? 'greedy' : strategy
    while (path.length < 10) {
      const choice = choose(actions, {
        initial: path,
        seed: random,
        deadline,
        iterations: Math.min(24, 96 - used),
        strategy: competing && used < 96 ? policy : 'greedy',
      })
      used += choice.rollouts
      if (!choice.action) break
      const actual = pool.get(choice.action)
      const checked = resolve(actual.id)
      if (checked.digest !== actual.digest) throw Error('Search snapshot changed')
      path.push(actual)
      trace.push({
        ...choice,
        alternatives: choice.alternatives.slice(0, 6),
        observed: actual.role,
      })
    }
    const missing = actions.filter(
      (x) => !path.includes(x) && (structured.has(x.role) || x.objection),
    )
    const docs = path.map((x) => x.source)
    const route = discover(question, docs, { learn: true }),
      answer = calculate(docs, route)
    const unresolved = path.some((x) => x.meta.record !== 'complete')
      ? 'An earlier attempt did not complete. Review the original assumptions before reuse.'
      : missing.length
        ? 'Review the remaining linked records before calculating.'
        : sites.length && path.some((x) => x.role === 'objection')
          ? 'Resolve the unclassified objection against the original.'
          : null
    const selected = path.map((x) => x.id)
    const counts = new Map()
    for (const x of path) counts.set(x.digest, (counts.get(x.digest) || 0) + 1)
    const blocked =
      unresolved ||
      ([...counts.values()].some((n) => n > 6) ? 'Narrow the range to six spans per source.' : null)
    const result = {
      epoch: version,
      key,
      selected,
      blocked,
      reason:
        blocked || answer.reason || 'The original register and its coverage rules are available.',
      method: route.route || sites.length ? 'research' : 'evidence',
      search: {
        seed: random,
        policy,
        trigger: competing ? 'Competing sources or exceptions' : 'Direct lookup',
        rollouts: used,
        trace,
        stopped: missing.length
          ? 'Capacity reached'
          : path.length
            ? 'No further eligible links'
            : 'Missing source',
        coverage: [...new Set(path.flatMap((x) => x.cover))],
        checked: answer.status,
        links: path.map((x) => ({ id: x.id, via: x.via, opens: x.unlock })),
        rejected: ranked.filter((id) => !selected.includes(id)),
        families: dedup.size,
        candidates: pool.size,
        prefix,
      },
    }
    if (!raw && !trial) {
      sql('INSERT OR REPLACE INTO memory_cache VALUES(?,?,1,?)').run(
        key,
        Date.now(),
        JSON.stringify({ key, epoch: version, result, integrity: digest(result) }),
      )
      db.exec(
        'DELETE FROM memory_cache WHERE key NOT IN (SELECT key FROM memory_cache ORDER BY stamp DESC LIMIT 64)',
      )
    }
    return finish(result, false)
  }
  function bind(run, preview) {
    if (!preview || preview.epoch !== epoch() || preview.blocked)
      throw Error('Refresh the evidence before starting.')
    for (const id of preview.selected) {
      const ref = resolve(id)
      sql("INSERT OR IGNORE INTO dependencies VALUES(?,?,'memory')").run(run, ref.run)
    }
    const { items, ...trace } = preview
    trace.origins = items.map((i) => ({
      run: i.run,
      locator: i.source.locator,
      label: i.source.label,
      role: i.role,
      hash: i.digest,
    }))
    sql('INSERT INTO memory_plans VALUES(?,?,?)').run(run, epoch(), JSON.stringify(trace))
  }
  function exclude(id) {
    const ref = resolve(id)
    sql('INSERT OR IGNORE INTO memory_block VALUES(?)').run(ref.digest)
    for (const { run } of sql('SELECT DISTINCT run FROM memory_spans WHERE digest=?').all(
      ref.digest,
    )) {
      erase(run)
      index(get(run))
    }
    bump()
  }
  function request(key) {
    const row = sql('SELECT * FROM memory_cache WHERE key=?').get(key)
    if (!row || row.visits < 2)
      throw Error('Revisit the same collection twice before a private trial.')
    const path = checkedPath(row)
    if (!path || path.blocked) throw Error('Reopen an eligible archive search.')
    const ids = path.selected.filter(
      (id) => !['correction', 'objection'].includes(resolve(id).role),
    )
    if (ids.length < 2 || ids.length > 10) throw Error('Choose a stable multi-source collection.')
    for (const id of ids) {
      const item = resolve(id)
      if (
        item.meta.record !== 'complete' ||
        sql(
          "SELECT 1 FROM dispositions d JOIN memory_spans s ON d.run=s.run WHERE s.digest=? AND d.state IN ('audit','excluded')",
        ).get(item.digest)
      )
        throw Error('Source excluded from learning.')
    }
    if (sql('SELECT count(*) n FROM memory_builds WHERE state=?').get('queued').n >= 4)
      throw Error('Trial queue is full.')
    const name = digest([layout, JSON.stringify(ids)])
    sql("INSERT OR IGNORE INTO memory_builds VALUES(?,?,?,'queued',?,NULL,NULL)").run(
      name,
      Date.now(),
      epoch(),
      JSON.stringify(ids),
    )
    return name
  }
  function pending() {
    const row = sql(
      "SELECT * FROM memory_builds WHERE state='queued' AND epoch=? ORDER BY stamp LIMIT 1",
    ).get(epoch())
    if (!row) return
    try {
      if (digest([layout, row.inputs]) !== row.key) throw Error('Invalid manifest')
      return { ...row, data: guard(study(JSON.parse(row.inputs).map((id) => resolve(id).source))) }
    } catch {
      sql('DELETE FROM memory_builds WHERE key=?').run(row.key)
    }
  }
  function commit(row, prefix) {
    if (
      row.epoch !== epoch() ||
      !sql("SELECT 1 FROM memory_builds WHERE key=? AND state='queued'").get(row.key)
    )
      return false
    const qualification = prefix && qualify(row.data, prefix)
    const artifact = JSON.stringify(prefix ? { ...prefix, qualification } : null)
    if (artifact.length > 400000) throw Error('Prefix exceeds storage budget')
    sql('UPDATE memory_builds SET state=?,artifact=?,checksum=? WHERE key=?').run(
      qualification?.usable ? 'trial' : 'rejected',
      artifact,
      digest([layout, row.inputs, artifact]),
      row.key,
    )
    db.exec(
      'DELETE FROM memory_builds WHERE key NOT IN (SELECT key FROM memory_builds ORDER BY stamp DESC LIMIT 4)',
    )
    return true
  }
  const format = digest([layout, 'lines/1', 'research/1'])
  if (!sql('SELECT 1 FROM memory_format WHERE signature=?').get(format)) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(
        'DELETE FROM memory_format; DELETE FROM memory_docs; DELETE FROM memory_spans; DELETE FROM memory_keys; DELETE FROM memory_words',
      )
      sql('INSERT INTO memory_format VALUES(?)').run(format)
      bump()
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return {
    admit,
    index,
    remove,
    seed,
    search,
    rank,
    epoch,
    resolve,
    bind,
    plan,
    exclude,
    request,
    pending,
    commit,
    disabled,
    revoke() {
      db.exec(
        "DELETE FROM memory_builds; UPDATE memory_plans SET epoch=-1 WHERE json_extract(trace,'$.search.prefix') IS NOT NULL AND run IN (SELECT id FROM runs WHERE json_extract(record,'$.status')!='complete')",
      )
    },
    status(selected) {
      const builds = sql(
        'SELECT key,state,stamp,inputs FROM memory_builds WHERE epoch=? ORDER BY stamp DESC LIMIT 8',
      ).all(epoch())
      return builds
        .filter((row) => !selected || JSON.parse(row.inputs).every((id) => selected.includes(id)))
        .map(({ key, state, stamp }) => ({ key, state, stamp }))
    },
    reset(suspend = false) {
      if (suspend) db.exec('INSERT OR IGNORE INTO memory_suspended VALUES(1)')
      else db.exec('DELETE FROM memory_suspended')
      db.exec(
        'DELETE FROM memory_arrivals; DELETE FROM memory_docs; DELETE FROM memory_spans; DELETE FROM memory_keys; DELETE FROM memory_words',
      )
      bump()
    },
  }
}
