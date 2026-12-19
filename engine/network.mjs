// A bounded inverted index connects runs without turning outputs into new sources.
import { features, relation, connected, answerLead, questionSource } from './connections.mjs'
import { reference, digest } from './assembly.mjs'
const tests = {
  conditioning:
    'Compare groups inside the same conditions. Reject the comparison if either group is absent.',
  budget:
    'Hold the resource ceiling fixed. Count missed targets and absolute cost separately from a better score.',
  sampling:
    'Shift the observation schedule and check a control series. A repeating observation can be a sampling effect.',
  omission: 'Restore omitted observations and check whether the answer or denominator changes.',
  holdout:
    'Freeze the rule before opening a new sample. Count failures separately from development results.',
}
function roles(r) {
  if (r.status !== 'complete') return {}
  const end = r.steps.at(-1).artifact,
    first = r.steps[0].artifact
  const map = {}
  if (first.groups) map.conditioning = 'group means by ' + first.column
  if (end.matched && end.pooled) map.conditioning = 'within-category differences in ' + end.unit
  if (end.flux) {
    map.sampling = 'target and control dips'
    map.holdout = 'reserved observing nights'
  }
  if (end.chosen) {
    map.budget = 'passage count versus citation recall'
    map.omission = 'missed exceptions'
    map.holdout = 'unseen documents'
  }
  if (end.checker || end.cost?.rows) map.budget = 'items per box versus total boxes'
  if (end.result?.current) map.omission = 'missing days in a measured average'
  if (end.dispute !== undefined) map.omission = 'qualifications and conflicting accounts'
  if (first.design?.type === 'timing') {
    map.sampling = 'phase and drift'
    map.budget = 'readings versus distinct starts'
  }
  if (first.design?.type === 'packing') {
    map.conditioning = 'weight bands within a capacity'
    map.holdout = 'new capacity blocks'
  }
  return map
}
export function network(db, get, { off, backward = true, reactivate = true, transfer = true }) {
  const sql = (s) => db.prepare(s)
  db.exec(`CREATE TABLE IF NOT EXISTS profiled(run TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS cues(run TEXT,pos INTEGER,term TEXT,PRIMARY KEY(run,pos,term));
 CREATE INDEX IF NOT EXISTS cue_hits ON cues(term,run);
 CREATE TABLE IF NOT EXISTS connections(a TEXT,b TEXT,kind TEXT,detail TEXT,PRIMARY KEY(a,b));
 CREATE INDEX IF NOT EXISTS incoming_connection ON connections(b);`)
  function clear(id) {
    sql('DELETE FROM profiled WHERE run=?').run(id)
    sql('DELETE FROM cues WHERE run=?').run(id)
    sql('DELETE FROM connections WHERE a=? OR b=?').run(id, id)
  }
  const valid = (id) => {
    const r = get(id)
    return r?.visibility === 'local' &&
      sql("SELECT stamp FROM coverage WHERE run=? AND status='indexed'").get(id)?.stamp ===
        digest(r)
      ? r
      : null
  }
  function attach(a, b, hit) {
    if (!hit) return
    const { report, pos, other, method } = hit
    sql('INSERT OR REPLACE INTO connections VALUES(?,?,?,?)').run(
      a.id,
      b.id,
      report.kind,
      JSON.stringify({ pos, other, method, report }),
    )
    if (reactivate && method)
      sql("UPDATE standing SET dirty=1 WHERE root=? AND state!='stopped'").run(a.id)
  }
  function analyze(a, b) {
    const options = []
    if (!a.sources.length && a.plan.method === 'evidence' && !b.assembly && !b.lineage) {
      for (const [j, s] of b.sources.entries()) {
        const test = answerLead(a.question, s)
        if (test) options.push({ pos: -1, other: j, report: test.report, method: 'evidence' })
      }
    }
    if (!a.lineage && !b.lineage && !a.assembly && !b.assembly)
      for (const [i, x] of a.sources.entries())
        for (const [j, y] of b.sources.entries()) {
          const test = relation(x, y)
          if (!test) continue
          const { report, method } = test
          if (
            report.kind === 'method' &&
            (!transfer || a.plan.method !== 'table' || b.plan.method !== 'matched')
          )
            continue
          const auto =
            a.status === 'complete' &&
            a.sources.length === 1 &&
            ((method === 'matched' &&
              a.plan.method === 'table' &&
              a.plan.group === 2 &&
              a.plan.value === 3) ||
              (method === 'evidence' && a.plan.method === 'evidence' && report.kind === 'conflict'))
          options.push({ pos: i, other: j, report, method: auto ? method : null })
        }
    if (options.length) {
      const best = options.find((x) => x.method) || options[0]
      if (options.filter((x) => x.method).length > 1) best.method = null
      return best
    }
    if (!transfer || a.plan.method === b.plan.method) return
    const left = roles(a),
      right = roles(b)
    const key = Object.keys(left).find((k) => right[k])
    if (!key) return
    const other = b.steps.at(-1)
    return {
      method: null,
      report: {
        kind: 'analogy',
        anchor: key,
        reason: 'Compare ' + left[key] + ' with ' + right[key] + '.',
        right: other.observation,
        left: a.steps.at(-1).observation,
        positions: [a.steps.length, other.id],
        next: tests[key] + ' The other study supplies a test idea only.',
      },
    }
  }
  function index(r) {
    if (off || !['complete', 'failed', 'paused', 'stopped'].includes(r.status)) return
    sql('INSERT OR IGNORE INTO profiled VALUES(?)').run(r.id)
    if (
      r.visibility !== 'local' ||
      r.problem?.proposal?.goal === 'induce' ||
      r.plan.method === 'figure'
    )
      return
    const insert = sql('INSERT OR IGNORE INTO cues VALUES(?,?,?)')
    if (!r.lineage && !r.assembly)
      for (const [i, s] of r.sources.entries()) for (const k of features(s)) insert.run(r.id, i, k)
    if (!r.sources.length && r.plan.method === 'evidence')
      for (const key of features(questionSource(r.question))) insert.run(r.id, -1, key)
    for (const key of Object.keys(roles(r))) insert.run(r.id, -1, 'role:' + key)
    const peers = sql(
      `SELECT b.run, SUM(CASE WHEN a.term LIKE 'keys:%' THEN 100 WHEN a.term LIKE 'id:%' THEN 20 WHEN a.term LIKE 'role:%' THEN 3 ELSE 1 END) weight FROM cues a JOIN cues b ON a.term=b.term WHERE a.run=? AND b.run!=a.run GROUP BY b.run HAVING weight>=3 ORDER BY weight DESC,b.run LIMIT 24`,
    ).all(r.id)
    const related = sql(
      'WITH RECURSIVE ancestors(id) AS (SELECT source FROM dependencies WHERE run=? UNION SELECT source FROM dependencies JOIN ancestors ON dependencies.run=ancestors.id) SELECT 1 FROM ancestors WHERE id=?',
    )
    for (const peer of peers) {
      const b = valid(peer.run)
      if (
        !b ||
        related.get(r.id, b.id) ||
        related.get(b.id, r.id) ||
        r.sources.some((x) => b.sources.some((y) => x.sha256 === y.sha256))
      )
        continue
      const [newer, older] = r.created >= b.created ? [r, b] : [b, r]
      if (backward) attach(newer, older, analyze(newer, older))
      if (reactivate) attach(older, newer, analyze(older, newer))
    }
  }
  function links(id) {
    if (off) return []
    const root = sql('SELECT root FROM work WHERE id=?').get(id)?.root || id
    const seen = new Set()
    return sql(
      "SELECT b,detail FROM connections WHERE a=? ORDER BY CASE kind WHEN 'conflict' THEN 0 WHEN 'join' THEN 1 WHEN 'method' THEN 2 WHEN 'lead' THEN 3 ELSE 4 END,b LIMIT 32",
    )
      .all(root)
      .flatMap(({ b, detail }) => {
        const source = valid(b)
        if (!source) return []
        const { report, other, method } = JSON.parse(detail)
        const code =
          report.kind +
          '|' +
          (report.right || report.anchor) +
          '|' +
          (source.sources[other]?.sha256 || source.plan.method)
        if (seen.has(code)) return []
        seen.add(code)
        return [
          {
            id: b,
            question: source.question,
            method: source.plan.method,
            action: method,
            locator: source.sources[other]?.locator,
            ...report,
          },
        ]
      })
      .slice(0, 6)
  }
  function propose(root, current) {
    const matches = links(root.id).filter((x) => x.action)
    if (!matches.length) return
    if (current.lineage?.version === 'connection/1') {
      if (
        matches.some(
          (x) => !current.lineage.inputs.some((input) => input.run === x.id) && x.kind !== 'method',
        )
      )
        throw Error(
          'New evidence needs review. Compare it with the current inputs before replacing the finding.',
        )
      return
    }
    if (matches.length > 1 && matches.some((x) => x.kind !== 'method'))
      throw Error('Several possible sources. Inspect the connections before choosing a comparison.')
    const match = matches[0],
      peer = valid(match.id)
    if (!peer) return
    const { pos, other } = JSON.parse(
      sql('SELECT detail FROM connections WHERE a=? AND b=?').get(root.id, peer.id).detail,
    )
    const input = [...(pos === -1 ? [] : [reference(root, pos)]), reference(peer, other)]
    const test = connected(input, root.question)
    return {
      ...test,
      decision: test.report.reason,
      token: digest(['connection/1', test.method, input.map((x) => x.source.sha256)]),
    }
  }
  return { clear, index, links, propose }
}
