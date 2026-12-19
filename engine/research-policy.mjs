// Local, permissioned *shadow* controller. Learn which bounded view to
// try first. The checker and the final set of obligations are immutable.
import { DatabaseSync } from 'node:sqlite'
import { embed, dot, words } from './cartridge.mjs'
import { fresh, slate, successor, ndcg } from './ranking.mjs'
import { discover, calculate } from './research.mjs'
import { contextFor } from './context.mjs'
import { seal, selectAction } from './governor.mjs'

export const menu = Object.freeze(
  [
    ['query', false, 2, false, false, 0],
    ['follow', true, 5, false, true, 0],
    ['check', false, 4, true, true, 0],
    ['backtrack', true, 6, true, true, 1],
    ['stop', false, 0, false, false, 0],
  ].map(([kind, join, breadth, compact, challenge, retry]) =>
    Object.freeze({
      id: kind,
      kind,
      join,
      breadth,
      compact,
      challenge,
      retry,
      impact: 1,
      distinguish: 1,
      independence: 1,
      cost: 1,
    }),
  ),
)
export const blank = () => menu.map(() => Array(7).fill(0))
export function features(sources) {
  const has = (re) => +sources.some((s) => re.test(s.text))
  return [
    1,
    has(/refer to|bulletin|notice/i),
    has(/replaces|missing|except/i),
    has(/^Dataset,Window,Row,/m),
    has(/(?:,0(?:\.0*)?)(?:\r?\n|$)/),
    Math.min(1, sources.reduce((n, s) => n + s.text.length, 0) / 5400),
    sources.length / 10,
  ]
}
function logits(w, x) {
  return w.map((row) => row.reduce((a, b, j) => a + b * x[j], 0))
}
export function suggest(w, x) {
  const z = logits(w, x)
  const bonus = Object.fromEntries(menu.map((p, i) => [p.kind, z[i]]))
  return selectAction({ done: [], keys: [], left: 1, steps: 1, seed: 17, observation: x }, menu, {
    bonus,
  }).selected
}
// Rewards are measured on the closed snapshot. A premature stop on a
// solvable problem receives no credit. No expected action is supplied.
export function replay(d, truth) {
  const x = features(d.sources)
  const observations = menu.map((a) => {
    if (!a.breadth) return { supported: false, searches: 0, reward: truth.current ? -1 : 0.5 }
    const t = discover(d.question, d.sources, {
      learn: a.join,
      limit: a.breadth,
      adapt: a.challenge,
      rerank: a.challenge,
    })
    const c = calculate(d.sources, t)
    const raw = a.retry ? contextFor(d, t.selected, c, false, t) : null
    const retry = !!raw?.blocked
    const packet = raw && !retry ? raw : contextFor(d, t.selected, c, a.compact, t)
    const same =
      !!truth.current &&
      !!c.current &&
      !packet.blocked &&
      c.unit === truth.unit &&
      seal(c.current) === seal(truth.current) &&
      seal(c.missed) === seal(truth.missed)
    const reward =
      (same ? 1 : c.current ? -1 : truth.current ? -0.5 : 0.35) -
      0.03 * t.log.length -
      0.02 * Number(retry) -
      0.01 * Number(a.challenge)
    return { supported: same, searches: t.log.length, status: c.status, reward }
  })
  return { x, observations, answerable: !!truth.current }
}
export function train(parent, rows, { mode = 'policy', seed = 17, rate = 0.18, epochs = 5 } = {}) {
  const w = structuredClone(parent)
  const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  let updates = 0,
    skipped = 0,
    gradient = 0
  for (let epoch = 0; epoch < epochs; epoch++)
    for (const { x, observations } of rows) {
      const z = logits(w, x),
        e = z.map((a) => Math.exp(a - Math.max(...z))),
        sum = e.reduce((a, b) => a + b)
      const p = e.map((a) => a / sum)
      const rewards = observations.map((a) => a.reward)
      if (new Set(rewards).size === 1) {
        skipped++
        continue
      }
      const supervised = mode === 'supervised'
      const draws = supervised
        ? [rewards.indexOf(Math.max(...rewards))]
        : Array.from({ length: 8 }, () => {
            let u = rng()
            for (const [i, v] of p.entries()) if ((u -= v) <= 0) return i
            return p.length - 1
          })
      const mean = draws.reduce((n, i) => n + rewards[i], 0) / draws.length
      if (!supervised && draws.every((i) => rewards[i] === rewards[draws[0]])) {
        skipped++
        continue
      }
      // On-policy REINFORCE, leave-one-out group baseline. Freeze probabilities
      // until every sample from the group has contributed exactly once.
      for (let j = 0; j < p.length; j++) {
        const coeff =
          draws.reduce(
            (n, i) =>
              n +
              ((i === j ? 1 : 0) - p[j]) *
                (supervised ? 1 : ((rewards[i] - mean) * draws.length) / (draws.length - 1)),
            0,
          ) / draws.length
        for (let k = 0; k < x.length; k++) {
          const g = coeff * x[k]
          gradient += g * g
          w[j][k] = Math.min(5, Math.max(-5, w[j][k] + rate * g))
        }
      }
      updates++
    }
  return { w, updates, skipped, gradient: Math.sqrt(gradient) }
}
export function evaluate(w, rows) {
  const obs = rows.map(
    ({ x, observations }) =>
      observations[menu.findIndex((a) => a.kind === (typeof w === 'string' ? w : suggest(w, x)))],
  )
  return {
    n: obs.length,
    supported: obs.filter((v) => v.supported).length,
    reward: obs.reduce((n, x) => n + x.reward, 0) / Math.max(1, obs.length),
  }
}
export function qualify(parent, candidate, probe, retain) {
  const prior = evaluate(parent, probe),
    next = evaluate(candidate, probe)
  const before = evaluate(parent, retain),
    after = evaluate(candidate, retain)
  const reader = evaluate('backtrack', probe)
  const mixed = (xs) =>
    xs.some((x) => x.answerable === true) && xs.some((x) => x.answerable === false)
  const failures = []
  if (!mixed(probe) || !mixed(retain)) failures.push('missing coverage')
  for (const row of [...probe, ...retain]) {
    const action = suggest(candidate, row.x)
    const chosen = row.observations[menu.findIndex((a) => a.kind === action)]
    if (row.answerable && action === 'stop') failures.push('premature stop')
    if (!row.answerable && chosen.status === 'supported') failures.push('false support')
    if (
      !chosen.supported &&
      (evaluate(parent, [row]).supported || evaluate('backtrack', [row]).supported)
    )
      failures.push('lost support')
  }
  if (next.reward <= Math.max(prior.reward, reader.reward)) failures.push('no gain')
  if (after.reward < before.reward) failures.push('retention')
  return {
    accepted: failures.length === 0,
    failures: [...new Set(failures)],
    reader,
    prior,
    next,
    before,
    after,
  }
}
// Rank only originals from one completed, independently checked chain.
// Only features and rewards survive. No pasted contents or identifiers.
function evidence(r) {
  const trace = r.steps[1]?.artifact.trace
  if (!trace?.route) return
  const relevant = new Set([
    trace.route.site,
    trace.route.register,
    trace.route.table,
    trace.crosswalk?.link,
    ...(trace.quality ?? []),
  ])
  const terms = words(r.question)
    .filter((w) => w.length > 1)
    .slice(0, 30)
  if (!terms.length) return
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE VIRTUAL TABLE snippets USING fts5(body,id UNINDEXED)')
    const insert = db.prepare('INSERT INTO snippets VALUES(?,?)')
    r.sources.forEach((s, i) => insert.run(s.text, i))
    const lexical = db
      .prepare('SELECT id FROM snippets WHERE snippets MATCH ? ORDER BY rank,id')
      .all(terms.map((t) => '"' + t + '"').join(' OR '))
      .map((v) => v.id)
    const q = embed(r.question)
    const dense = r.sources
      .map((s, i) => ({ i, v: dot(q, embed(s.text)) }))
      .sort((a, b) => b.v - a.v)
      .map((v) => v.i)
    const { ids, features } = slate(r.question, lexical, dense, (i) => r.sources[i].text)
    const labels = ids.map((i) => Number(relevant.has(i)))
    if (!labels.includes(0) || !labels.includes(1)) return
    return {
      features,
      labels,
      ideal: labels.toSorted((a, b) => b - a),
      lex: lexical.map((i) => Number(relevant.has(i))),
    }
  } finally {
    db.close()
  }
}
export function policyLedger(db) {
  const sql = (s) => db.prepare(s)
  db.exec(`CREATE TABLE IF NOT EXISTS research_examples(source TEXT PRIMARY KEY,run TEXT,body TEXT);
 CREATE TABLE IF NOT EXISTS research_windows(id TEXT PRIMARY KEY,parent TEXT,config TEXT,candidate TEXT,report TEXT,accepted INTEGER,at INTEGER);`)
  // Earlier windows lack the answerability audit. Never resurrect their weights.
  const active = "json_extract(config,'$.version')=2"
  const current = "json_type(body,'$.answerable') IS NOT NULL"
  const latest = (accepted = false) =>
    sql(
      'SELECT * FROM research_windows WHERE ' +
        active +
        (accepted ? ' AND accepted=1' : '') +
        ' ORDER BY rowid DESC LIMIT 1',
    ).get()
  function checked(row) {
    const w = JSON.parse(row.candidate),
      report = JSON.parse(row.report)
    if (
      JSON.parse(row.config).menu !== seal(menu) ||
      row.accepted !== +report.accepted ||
      row.id !== seal([row.parent, row.config, w, row.report])
    )
      throw Error('Research checkpoint changed')
    return { w, report }
  }
  function checkpoint() {
    const row = latest(true)
    return row ? checked(row).w : blank()
  }
  function forget(source) {
    if (sql('DELETE FROM research_examples WHERE source=?').run(source).changes)
      db.exec('DELETE FROM research_windows')
  }
  const waiting = () => sql('SELECT count(*) n FROM research_examples WHERE ' + current).get().n
  const due = () => waiting() >= (latest()?.at || 0) + 4
  function optimize() {
    if (!due()) return
    // Consume complete windows in order even after an idle backlog.
    const count = (latest()?.at || 0) + 4
    const rows = sql(
      'SELECT body FROM research_examples WHERE ' + current + ' ORDER BY rowid LIMIT ? OFFSET ?',
    )
      .all(Math.min(count, 32), Math.max(0, count - 32))
      .map((x) => JSON.parse(x.body))
    const parent = latest(true)?.id || seal(blank()),
      w = checkpoint()
    const config = JSON.stringify({
      version: 2,
      seed: count,
      rate: count % 8 ? 0.18 : 0.08,
      menu: seal(menu),
    })
    const probe = rows.slice(-4).filter((x) => x.held)
    const pool = rows.filter((x) => !x.held)
    const old = rows.slice(0, -4).filter((x) => x.held)
    const used = new Set(pool.flatMap((x) => x.origins))
    // Do not learn on a prior holdout, including repeated evidence in a new package.
    const overlap =
      [...old, ...probe].some((x) => x.origins.some((id) => used.has(id))) || probe.length !== 2
    const yes = pool.filter((x) => x.answerable),
      no = pool.filter((x) => !x.answerable)
    const size = Math.min(yes.length, no.length)
    const training =
      size && !overlap ? yes.slice(-size).flatMap((v, i) => [v, no[no.length - size + i]]) : []
    const { w: candidate, ...metrics } = train(w, training, JSON.parse(config))
    const result = qualify(w, candidate, probe, [...pool, ...old])
    if (!training.length) {
      result.accepted = false
      result.failures.push('no balanced update')
    }
    if (overlap) {
      result.accepted = false
      result.failures.push('shared evidence')
    }
    // Check against both fusion and plain lexical search before retaining a ranking for shadow use.
    const previous = latest()
    const rankParent = previous ? checked(previous).report.rankState : fresh()
    const rankRows = (xs) => xs.map((x) => x.ranking).filter(Boolean)
    const held = rankRows(probe),
      learn = rankRows(pool)
    let ranking
    if (!overlap && held.length && learn.length) {
      ranking = successor(rankParent, learn, held, rankRows(old))
      const lexical = held.reduce((s, r) => s + ndcg(r.lex, r.ideal), 0) / held.length
      if (ranking.next <= lexical) {
        ranking.accepted = false
        ranking.state = rankParent
      }
      ranking.lexical = lexical
    }
    const report = JSON.stringify({
      ...result,
      trained: training.length,
      ranking,
      rankState: ranking?.state ?? rankParent,
      ...metrics,
      supervised: evaluate(train(w, training, { mode: 'supervised' }).w, probe),
    })
    const id = seal([parent, config, candidate, report])
    sql('INSERT INTO research_windows VALUES(?,?,?,?,?,?,?)').run(
      id,
      parent,
      config,
      JSON.stringify(candidate),
      report,
      +result.accepted,
      count,
    )
    return result
  }
  return {
    append(r, source) {
      if (sql('SELECT 1 FROM research_examples WHERE source=?').get(source)) return
      const row = replay(r, r.steps.at(-1).artifact.result)
      row.origins = r.sources.map((s) => seal(s.text))
      row.held = waiting() % 4 >= 2
      if (row.answerable) row.ranking = evidence(r)
      row.proposal = suggest(checkpoint(), row.x)
      sql('INSERT OR IGNORE INTO research_examples VALUES(?,?,?)').run(
        source,
        r.id,
        JSON.stringify(row),
      )
    },
    forget,
    checkpoint,
    due,
    optimize,
    rollback: () => db.exec('DELETE FROM research_windows;DELETE FROM research_examples'),
    status() {
      const last = latest()
      const report = last ? checked(last).report : null
      if (report) {
        delete report.rankState
        if (report.ranking) {
          delete report.ranking.state
          delete report.ranking.candidate
        }
      }
      return {
        mode: 'shadow',
        examples: waiting(),
        windows: sql('SELECT count(*) n FROM research_windows WHERE ' + active).get().n,
        due: due(),
        latest: report,
      }
    },
  }
}
