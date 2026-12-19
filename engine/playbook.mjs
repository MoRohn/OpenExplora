// Candidate procedures only change inspection order. They never adjudicate a
// rule or rank an edition by popularity. Proof obligations stay fixed.
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)
export function inspectionPlan(receipt, evidence, history = []) {
  const { result, alternatives, reason } = receipt
  const changed =
    alternatives.length === 2 &&
    alternatives[0].groups.some((g, i) => g.count !== alternatives[1].groups[i].count)
  const roles = [
    [
      'policy',
      changed || reason === 'Missing governing edition' ? 1 : 0.25,
      'Find the applicable edition, including replacements.',
    ],
    [
      'measurements',
      reason === 'Conflicting measurements' || result?.direction === 'unknown' ? 2 : 0.125,
      'Reopen the rows and check the flags and units.',
    ],
    ['copies', 0, 'Check another copy of an existing observation.'],
  ]
  const actions = roles
    .map(([role, gain, action]) => {
      const rows = history.filter((x) => x.role === role)
      const probability = (1 + rows.filter((x) => x.hit).length) / (2 + rows.length)
      const cost = rows.length ? Math.max(0.01, avg(rows.map((x) => x.ms))) : 1
      return {
        role,
        action,
        probability,
        observations: rows.length,
        estimatedMs: rows.length ? cost : null,
        score: (gain * probability) / cost,
      }
    })
    .sort((a, b) => b.score - a.score)
  // A sufficient path contains one compatible representative per required
  // role. Distinct conflicting policies cannot be dropped to shorten a path.
  const targets = evidence.filter((x) => receipt.active.includes(x.id))
  const samples = evidence.filter((x) => x.role === 'measurements')
  const smallest = (items) =>
    items.toSorted((a, b) => a.excerpt.length - b.excerpt.length || a.id - b.id)[0]?.id
  return {
    actions,
    selected: actions[0].role,
    alternatives: alternatives.map((v) => ({ include: v.include, prediction: v.title })),
    required: [
      { role: 'measurements', any: samples.map((e) => e.id) },
      { role: 'policy', any: targets.map((e) => e.id) },
    ],
    proof: !reason && result.direction !== 'unknown' ? [smallest(samples), smallest(targets)] : [],
    conflicts: reason?.startsWith('Conflicting')
      ? (reason === 'Conflicting measurements' ? samples : targets).map((e) => e.id)
      : [],
    stale: receipt.superseded,
    top: evidence
      .filter((e) => !receipt.superseded.includes(e.id))
      .slice(0, 5)
      .map((e) => e.id),
  }
}
export function playbook(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS inspection_log(scope TEXT,day TEXT,snapshot TEXT PRIMARY KEY,stamp INTEGER,body TEXT);
 CREATE TABLE IF NOT EXISTS inspection_trial(id INTEGER PRIMARY KEY,details TEXT,stamp INTEGER);`)
  const sql = (s) => db.prepare(s)
  const enabled = () => sql("SELECT 1 FROM training_control WHERE k='enabled' AND v='yes'").get()
  function observe(r, ms) {
    if (!enabled() || sql('SELECT 1 FROM inspection_log WHERE snapshot=?').get(r.snapshot)) return
    const body = {
      scope: r.scope,
      role: r.search.selected,
      hit: r.search.proof.length === 2,
      ms,
      missing: r.reason,
      actions: r.search.actions.map(({ role, score }) => ({ role, score })),
      cost: r.evidence.map((e) => [e.role, e.excerpt.length]),
      proof: r.search.proof.length,
    }
    sql('INSERT INTO inspection_log VALUES(?,?,?,?,?)').run(
      r.scope,
      r.at,
      r.snapshot,
      Date.now(),
      JSON.stringify(body),
    )
    sql(
      'DELETE FROM inspection_log WHERE rowid NOT IN (SELECT rowid FROM inspection_log ORDER BY rowid DESC LIMIT 128)',
    ).run()
  }
  function forget(scope) {
    sql('DELETE FROM inspection_log WHERE scope=?').run(scope)
    sql('DELETE FROM inspection_trial').run()
  }
  const reset = () => db.exec('DELETE FROM inspection_log; DELETE FROM inspection_trial')
  function due() {
    return (
      !!enabled() &&
      !!sql(
        `SELECT count(*) FROM inspection_log WHERE stamp>coalesce((SELECT max(stamp) FROM inspection_trial),0) HAVING count(*)>=4`,
      ).get()
    )
  }
  function maintain() {
    if (!due()) return false
    const rows = sql('SELECT body FROM inspection_log ORDER BY rowid')
      .all()
      .map((x) => JSON.parse(x.body))
    const families = [...new Set(rows.map((x) => x.scope))]
    const split = new Set(families.slice(0, Math.ceil(families.length / 2)))
    const train = rows.filter((x) => split.has(x.scope))
    const test = rows.filter((x) => !split.has(x.scope))
    const replay = (r, role) => {
      // How many distinct version headers would we inspect before we
      // establish both roles? Count a missing prerequisite as a full search.
      const list = r.cost.toSorted(([a], [b]) => Number(b === role) - Number(a === role))
      let n = 0
      const found = new Set()
      for (const [key] of list) {
        n++
        found.add(key)
        if (found.size === 2) break
      }
      return n
    }
    const candidate =
      avg(train.map((r) => replay(r, 'policy'))) < avg(train.map((r) => replay(r, 'measurements')))
        ? 'policy'
        : 'measurements'
    const result = {
      status: 'shadow',
      applicability: 'Dated two-period registers only',
      candidate,
      fit: train.length,
      held: test.length,
      prior: avg(test.map((r) => replay(r, 'measurements'))),
      trial: avg(test.map((r) => replay(r, candidate))),
      counterexample:
        'A contradictory later edition can invalidate the first role match. Check all eligible editions.',
      costMs: avg(rows.map((x) => x.ms)),
      missing: rows.filter((r) => r.missing).length,
      reviewBy: Date.now() + 7 * 86400000,
      rollback: 'Clear private inspection trials',
    }
    sql('INSERT OR REPLACE INTO inspection_trial VALUES(1,?,?)').run(
      JSON.stringify(result),
      Date.now(),
    )
    return true
  }
  function status() {
    const row = sql('SELECT details FROM inspection_trial').get()
    if (row) {
      const d = JSON.parse(row.details)
      if (d.reviewBy > Date.now()) return d
    }
    return null
  }
  return { observe, forget, due, maintain, status, reset }
}
