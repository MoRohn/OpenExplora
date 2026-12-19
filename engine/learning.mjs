import { discover, calculate } from './research.mjs'
// Private qualification set. Only the evaluator sees labels and counterexamples.
// The policy may change where to look. It cannot change the meaning of a value.
function controls() {
  const make = (label, text) => ({ label, text })
  const site = make('log', 'Firth station sensor T43 recorded flow in V1 and V2.')
  const key = make('catalog', 'T43 readings in G83. V1 and V2.')
  const sheet = make('data', 'Dataset,Window,Row,L\nG83,V1,1,6\nG83,V1,2,0\nG83,V2,1,3\nG83,V2,2,3')
  const link = make('index', 'G83 coverage flags refer to notice C44.')
  const valid = make('legend', 'C44 considers 0 a valid shutdown in all rows. Edition 1.')
  const wrong = make('neighbor', 'C45 considers 0 a valid shutdown in all rows. Edition 1.')
  const other = make(
    'unrelated',
    'C44 V1 row 2 marked 0 is missing telemetry. Replaces edition 1 for these rows. Edition 2.',
  )
  const direct = make('code', 'G83 zero codes count as measured days. Edition 1.')
  return [
    ['shutdown', [site, key, sheet, link, valid], 0],
    ['corrected', [site, key, sheet, link, valid, other], -50],
    ['different-code', [site, key, sheet, link, wrong], null],
    ['direct', [site, key, sheet, direct], 0],
    ['missing-bridge', [site, sheet, valid], null],
    ['unrelated', [wrong], null],
  ]
}
export function qualify(candidate = 'coverage-links/1') {
  const cases = controls().map(([name, sources, expected]) => {
    function attempt(learn) {
      const trace = discover('Firth station flow', sources, { learn })
      const answer = calculate(sources, trace)
      let value = answer.current?.percent ?? null
      if (learn && candidate === 'drop-all-zeros' && answer.covered) {
        const [a, b] = answer.current.groups.map((g) => {
          const rows = answer.covered.filter((x) => x.window === g.window && x.value !== 0)
          return rows.reduce((s, x) => s + x.value, 0) / rows.length
        })
        value = (100 * (b - a)) / a
      }
      return { value, pass: value === expected, searches: trace.log.length }
    }
    return { name, expected, baseline: attempt(false), trial: attempt(true) }
  })
  const passed = cases.filter((x) => x.trial.pass).length
  const gain = passed - cases.filter((x) => x.baseline.pass).length
  return {
    candidate,
    cases,
    passed,
    gain,
    accepted:
      passed >= 0.8 * cases.length &&
      gain >= 1 &&
      cases.every((x) => !x.baseline.pass || x.trial.pass),
  }
}
export function memory(db, get, isPublic) {
  db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS snapshots USING fts5(body,run UNINDEXED,position UNINDEXED,digest UNINDEXED);
 CREATE TABLE IF NOT EXISTS recipes(run TEXT PRIMARY KEY,role TEXT,details TEXT,expires INTEGER);
 CREATE INDEX IF NOT EXISTS recipe_role ON recipes(role,expires);
 CREATE TABLE IF NOT EXISTS indexed_runs(id TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS policies(id INTEGER PRIMARY KEY,run TEXT,state TEXT,expires INTEGER,details TEXT);
 CREATE TABLE IF NOT EXISTS watches(id TEXT PRIMARY KEY,term TEXT,afterRow INTEGER,next INTEGER,delay INTEGER,hit TEXT);`)
  db.exec(
    'CREATE TABLE IF NOT EXISTS lesson_review(id INTEGER PRIMARY KEY,next INTEGER,outcome TEXT)',
  )
  const insert = db.prepare('INSERT INTO snapshots VALUES(?,?,?,?)')
  function index(r) {
    if (
      isPublic ||
      r.assembly ||
      r.lineage ||
      !db.prepare('INSERT OR IGNORE INTO indexed_runs VALUES(?)').run(r.id).changes
    )
      return
    if (r.problem?.proposal?.goal === 'induce' || r.plan.method === 'figure') return
    r.sources.forEach((s, i) => {
      if (!['Prior computation', 'Derived table'].includes(s.kind))
        insert.run(s.text, r.id, i, s.sha256)
    })
    if (r.steps.at(-1)?.done && r.plan.method !== 'discovery')
      insert.run(r.question + '\n' + r.steps.at(-1).observation, r.id, -1, r.id)
    const route = r.steps[1]?.artifact.trace?.route
    if (r.plan.method === 'research' && route && r.plan.mode === 'keep') {
      db.prepare(
        'INSERT OR IGNORE INTO watches VALUES(?,?,(SELECT max(rowid) FROM snapshots),?,60000,NULL)',
      ).run(r.id, route.dataset, Date.now() + 60000)
    }
  }
  function seed() {
    if (isPublic) return
    for (const { id } of db
      .prepare(
        "SELECT id FROM runs WHERE id NOT IN (SELECT id FROM indexed_runs) AND json_extract(record,'$.status')='complete' LIMIT 50",
      )
      .all())
      index(get(id))
  }
  function remove(id) {
    for (const q of [
      'DELETE FROM snapshots WHERE run=?',
      'DELETE FROM indexed_runs WHERE id=?',
      'DELETE FROM policies WHERE run=?',
      'DELETE FROM recipes WHERE run=?',
      'DELETE FROM watches WHERE id=?',
    ])
      db.prepare(q).run(id)
    db.prepare('UPDATE watches SET hit=NULL WHERE hit=?').run(id)
    db.prepare('DELETE FROM lesson_review WHERE id NOT IN (SELECT id FROM policies)').run()
  }
  function related(q) {
    if (isPublic) return []
    const query = [...new Set(q.match(/[\p{L}\p{N}]{2,}/gu) || [])]
      .slice(0, 22)
      .map((w) => '"' + w + '"')
      .join(' OR ')
    if (!query) return []
    const seen = new Set()
    const hits = db
      .prepare(
        "SELECT run,position,digest FROM snapshots WHERE snapshots MATCH ? AND EXISTS (SELECT 1 FROM coverage c WHERE c.run=snapshots.run AND c.status='indexed') ORDER BY rank,rowid DESC LIMIT 60",
      )
      .all(query)
    return hits
      .flatMap((h) => {
        if (seen.has(h.digest)) return []
        seen.add(h.digest)
        const r = get(h.run)
        if (!r) return []
        const source =
          h.position === -1
            ? {
                kind: 'Prior computation',
                label: 'Previous Exploration',
                text: r.question + '\n' + r.steps.at(-1).observation,
                locator: r.id,
              }
            : r.sources[h.position]
        return [{ run: h.run, source }]
      })
      .slice(0, 10)
  }
  function policy(now = Date.now()) {
    if (isPublic) return null
    const row = db.prepare('SELECT * FROM policies ORDER BY id DESC LIMIT 1').get()
    return row
      ? {
          ...row,
          details: JSON.parse(row.details),
          enabled: row.state === 'active' && row.expires > now,
        }
      : null
  }
  function learn(id, action) {
    if (isPublic) throw Error('Private experience only')
    if (action === 'rollback') {
      db.prepare("UPDATE policies SET state='rolled back' WHERE state='active'").run()
      return policy()
    }
    const origin = get(id)
    if (!origin || origin.plan.method !== 'research')
      throw Error('Only a checked local research run can initiate qualification.')
    if (origin?.status !== 'complete' || !origin.steps.at(-1)?.artifact?.result?.missed?.length)
      throw Error('A verified coverage correction is required.')
    const details = {
      version: 'coverage-links/1',
      condition: 'A zero in a linked register and an explicit quality-code cross-reference',
      counterexample: 'Unrelated identifiers and genuine shutdown zeros must be retained.',
      trial: qualify(),
      rejected: qualify('drop-all-zeros'),
    }
    const save = db.prepare('INSERT INTO policies(run,state,expires,details) VALUES(?,?,?,?)')
    const row = save.run(id, 'candidate', Date.now() + 30 * 86400000, JSON.stringify(details))
    db.prepare("UPDATE policies SET state='superseded' WHERE state='active' AND id!=?").run(
      row.lastInsertRowid,
    )
    if (details.trial.accepted && !details.rejected.accepted)
      db.prepare("UPDATE policies SET state='active' WHERE id=?").run(row.lastInsertRowid)
    if (details.trial.accepted)
      db.prepare('INSERT INTO lesson_review VALUES(?,?,NULL)').run(
        row.lastInsertRowid,
        Date.now() + 86400000,
      )
    return policy()
  }
  function maintain(now = Date.now()) {
    if (isPublic) return
    // Re-evaluate only active, unexpired local strategies. Never change the
    // policy based on clicks, model responses or use of the search feature.
    const due = db
      .prepare(
        "SELECT r.id FROM lesson_review r JOIN policies p ON r.id=p.id WHERE p.expires>? AND p.state='active' AND r.next<=? ORDER BY r.next LIMIT 1",
      )
      .get(now, now)
    if (due) {
      const test = qualify()
      db.prepare('UPDATE lesson_review SET next=?,outcome=? WHERE id=?').run(
        now + 86400000,
        JSON.stringify(test),
        due.id,
      )
      if (!test.accepted)
        db.prepare("UPDATE policies SET state='rolled back' WHERE id=?").run(due.id)
      return true
    }
    const watch = db
      .prepare('SELECT * FROM watches WHERE next<=? AND hit IS NULL ORDER BY next LIMIT 1')
      .get(now)
    if (!watch) return
    const hit = db
      .prepare(
        "SELECT run FROM snapshots WHERE snapshots MATCH ? AND EXISTS (SELECT 1 FROM coverage c WHERE c.run=snapshots.run AND c.status='indexed') AND rowid>? AND position>=0 AND digest NOT IN (SELECT digest FROM snapshots WHERE run=?) ORDER BY rowid LIMIT 1",
      )
      .get('"' + watch.term + '"', watch.afterRow, watch.id)
    const delay = Math.min(86400000, watch.delay * 2)
    db.prepare('UPDATE watches SET hit=?,next=?,delay=? WHERE id=?').run(
      hit?.run || null,
      now + delay,
      delay,
      watch.id,
    )
    return true
  }
  return {
    index,
    seed,
    remove,
    related,
    remember(id, trial) {
      if (isPublic || !get(id)) throw Error('Private methods only')
      db.prepare('DELETE FROM recipes WHERE run=?').run(id)
      if (trial?.accepted)
        db.prepare('INSERT INTO recipes VALUES(?,?,?,?)').run(
          id,
          'packing',
          JSON.stringify(trial),
          Date.now() + 30 * 86400000,
        )
      return trial
    },
    recall(role) {
      if (isPublic) return null
      const row = db
        .prepare(
          'SELECT run,details FROM recipes WHERE role=? AND expires>? ORDER BY expires DESC LIMIT 1',
        )
        .get(role, Date.now())
      if (!row) return null
      const { i, method, limit, cheapest } = JSON.parse(row.details)
      return { run: row.run, method, limit, cheapest, source: get(row.run).sources[i] }
    },
    policy,
    learn,
    due(now = Date.now()) {
      return db
        .prepare(
          "SELECT 1 FROM watches WHERE next<=? AND hit IS NULL UNION ALL SELECT 1 FROM lesson_review r JOIN policies p ON p.id=r.id WHERE r.next<=? AND p.expires>? AND p.state='active' LIMIT 1",
        )
        .get(now, now, now)
    },
    maintain,
    watch: (id) => (isPublic ? null : db.prepare('SELECT * FROM watches WHERE id=?').get(id)),
  }
}
