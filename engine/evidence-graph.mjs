// Derived from local checked snapshots. No graph data is authoritative on replay.
import { origin } from './study.mjs'
import { seal } from './governor.mjs'
export const schema = `
CREATE TABLE IF NOT EXISTS research_nodes(id TEXT PRIMARY KEY,run TEXT NOT NULL,type TEXT NOT NULL,version TEXT NOT NULL,family TEXT,digest TEXT,body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS research_by_run ON research_nodes(run,type);
CREATE INDEX IF NOT EXISTS research_by_family ON research_nodes(family,type);
CREATE INDEX IF NOT EXISTS research_by_digest ON research_nodes(digest);
CREATE TABLE IF NOT EXISTS research_edges(src TEXT,relation TEXT,dst TEXT,PRIMARY KEY(src,relation,dst));
CREATE INDEX IF NOT EXISTS research_reverse ON research_edges(dst,relation);
CREATE TABLE IF NOT EXISTS research_schema(version INTEGER PRIMARY KEY);
INSERT OR IGNORE INTO research_schema VALUES(1);`
export function evidenceGraph(db, get) {
  const sql = (s) => db.prepare(s)
  db.exec('SAVEPOINT graph_install')
  try {
    db.exec(schema)
    db.exec('RELEASE graph_install')
  } catch (e) {
    db.exec('ROLLBACK TO graph_install; RELEASE graph_install')
    throw e
  }
  function remove(id) {
    sql(
      'DELETE FROM research_edges WHERE src IN (SELECT id FROM research_nodes WHERE run=?) OR dst IN (SELECT id FROM research_nodes WHERE run=?)',
    ).run(id, id)
    sql('DELETE FROM research_nodes WHERE run=?').run(id)
  }
  function index(r) {
    if (
      r.visibility !== 'local' ||
      r.imported ||
      r.status !== 'complete' ||
      r.problem?.proposal?.goal === 'induce'
    )
      return
    const version = seal(r)
    if (
      sql('SELECT version FROM research_nodes WHERE run=? LIMIT 1').get(r.id)?.version === version
    )
      return
    remove(r.id)
    const node = (k, type, body, family = null, digest = null) => {
      const id = r.id + '/' + k
      sql('INSERT INTO research_nodes VALUES(?,?,?,?,?,?,?)').run(
        id,
        r.id,
        type,
        version,
        family,
        digest,
        JSON.stringify(body),
      )
      return id
    }
    const edge = (a, type, b) =>
      sql('INSERT OR IGNORE INTO research_edges VALUES(?,?,?)').run(a, type, b)
    const s = r.study
    const decision = node('result', 'decision', {
      text: s?.decision || r.steps.at(-1)?.observation,
      at: r.created,
      method: r.plan.method,
    })
    const evidence = []
    for (const [i, x] of r.sources.entries()) {
      if (
        ['Prior computation', 'Derived table', 'Simulation setup', 'Generated summary'].includes(
          x.kind,
        )
      )
        continue
      const family = origin(x)
      const prior = sql(
        "SELECT id FROM research_nodes WHERE family=? AND type='evidence' ORDER BY rowid LIMIT 1",
      ).get(family)
      const id = node(
        'source/' + i,
        'evidence',
        {
          label: x.label,
          scope: x.locator,
          kind: x.kind,
          rights: 'local',
          acquired: r.created,
          published: x.locator.match(/published=(\d{4}-\d\d-\d\d)/)?.[1] || null,
          observed: x.text.match(/\d{4}-\d\d-\d\d/)?.[0] || null,
          applicable: x.text.match(/Edition \d+/)?.[0] || null,
          population: x.locator.match(/population=([^|]+)/)?.[1] || null,
          unit: s?.claims.find((n) => n.source === i && n.unit !== '%')?.unit || null,
          position: i,
        },
        family,
        x.sha256,
      )
      evidence[i] = id
      if (prior) edge(id, 'duplicates', prior.id)
      edge(decision, 'depends', id)
      const source = r.lineage?.inputs?.[i]
      if (source) edge(id, 'derived', source.run + '/source/' + source.position)
    }
    if (!s) return
    const exp = node('program', 'experiment', s.contract)
    edge(decision, 'derived', exp)
    for (const h of s.contract.hypotheses) edge(exp, 'tests', node(h.id, 'hypothesis', h))
    for (const [i, a] of s.actions.entries())
      edge(node('a/' + i, 'observation', a), 'supports', exp)
    for (const c of s.claims) {
      const id = node(c.id, 'claim', { metric: c.metric, value: c.value, unit: c.unit })
      edge(id, 'derived', node('calc/' + c.id, 'calculation', c))
      edge(decision, 'depends', id)
      if (evidence[c.source]) edge(evidence[c.source], 'supports', id)
      for (const x of s.checks)
        if (x.required && x.present && evidence[x.source]) edge(evidence[x.source], 'qualifies', id)
    }
    for (const [i, c] of s.conflicts.entries())
      edge(node('conflict/' + i, 'observation', c), 'challenges', decision)
    edge(node('objection', 'observation', { text: s.objection }), 'challenges', decision)
    edge(decision, 'qualifies', node('gap', 'question', { test: s.test, wake: s.wake }))
    if (s.claims.length)
      edge(
        node('finding', 'discovery', { scope: s.snapshot, decision: s.decision }),
        'derived',
        decision,
      )
    if (r.series) edge(decision, 'supersedes', r.series.previous + '/result')
  }
  function inspect(id) {
    const nodes = sql(
      `SELECT id,type,body,family,digest FROM research_nodes n WHERE run=? AND NOT EXISTS (SELECT 1 FROM denied d WHERE d.digest=n.digest) AND NOT EXISTS (SELECT 1 FROM memory_block b WHERE b.digest=n.digest) LIMIT 80`,
    ).all(id)
    const edges = sql(
      `SELECT e.* FROM research_edges e WHERE (src IN (SELECT id FROM research_nodes WHERE run=?) OR dst IN (SELECT id FROM research_nodes WHERE run=?)) AND NOT EXISTS (SELECT 1 FROM research_nodes n WHERE n.id IN(e.src,e.dst) AND (n.digest IN(SELECT digest FROM denied) OR n.digest IN(SELECT digest FROM memory_block))) LIMIT 240`,
    ).all(id, id)
    const descendants = sql(
      `WITH RECURSIVE impacted(id) AS (SELECT id FROM research_nodes WHERE run=? UNION SELECT src FROM research_edges JOIN impacted ON dst=impacted.id WHERE relation IN ('depends','derived','supersedes') LIMIT 500) SELECT DISTINCT run FROM impacted JOIN research_nodes n ON impacted.id=n.id WHERE run<>? LIMIT 50`,
    )
      .all(id, id)
      .map((x) => x.run)
    const prior = sql("SELECT dst FROM research_edges WHERE src=? AND relation='supersedes'")
      .get(id + '/result')
      ?.dst?.split('/')[0]
    return {
      nodes: nodes.map((x) => ({ ...x, body: JSON.parse(x.body) })),
      edges,
      descendants,
      prior: prior ? { id: prior, decision: get(prior)?.study?.decision } : null,
      origins: new Set(nodes.filter((n) => n.family).map((n) => n.family)).size,
    }
  }
  function pending() {
    return sql(
      "SELECT c.run FROM coverage c JOIN runs r ON r.id=c.run WHERE c.status='indexed' AND json_extract(record,'$.status')='complete' AND json_extract(record,'$.imported') IS NULL AND coalesce(json_extract(record,'$.problem.proposal.goal'),'')!='induce' AND NOT EXISTS(SELECT 1 FROM research_nodes WHERE run=c.run) LIMIT 1",
    ).get()?.run
  }
  function rebuild() {
    db.exec('SAVEPOINT graph_reindex')
    try {
      populate()
      db.exec('RELEASE graph_reindex')
    } catch (e) {
      db.exec('ROLLBACK TO graph_reindex;RELEASE graph_reindex')
      throw e
    }
  }
  function populate() {
    db.exec('DELETE FROM research_edges;DELETE FROM research_nodes')
    for (const { id, stamp } of sql(
      "SELECT run AS id,stamp FROM coverage WHERE status='indexed' ORDER BY rowid",
    ).iterate()) {
      const r = get(id)
      if (r && seal(r) === stamp) index(r)
    }
  }
  return { index, remove, rebuild, inspect, pending }
}
