// SQLite materialized indexes can be rebuilt. Runs, attempts, and directive decisions survive.
import { replaces } from './outlook.mjs'
import { network } from './network.mjs'
import { randomUUID } from 'node:crypto'
import { describe, build, digest, reference, explainRevision } from './assembly.mjs'
import { correction } from './coverage.mjs'
import { directive, accepted } from './record.mjs'

const terminal = (r) => ['complete', 'failed', 'stopped', 'paused'].includes(r.status)
const keyOf = (a) =>
  digest(['compare/1', a.channel, a.inputs.map((x) => [x.source.locator, x.source.sha256])])
const unique = (xs) => [...new Map(xs.map((x) => [x.source.sha256, x])).values()]
const limit = 64
export function continuity(
  db,
  get,
  { clock = Date.now, backward = true, reactivate = true, transfer = true, off = false } = {},
) {
  const sql = (s) => db.prepare(s)
  db.exec(`
 CREATE TABLE IF NOT EXISTS coverage(run TEXT PRIMARY KEY,status TEXT,stamp TEXT);
 CREATE TABLE IF NOT EXISTS material(run TEXT,pos INTEGER,channel TEXT,role TEXT,edition INTEGER,digest TEXT,family TEXT,PRIMARY KEY(run,pos));
 CREATE INDEX IF NOT EXISTS incoming ON material(channel,role,edition DESC);
 CREATE INDEX IF NOT EXISTS source_family ON material(family,digest);
 CREATE VIRTUAL TABLE IF NOT EXISTS scientific USING fts5(run UNINDEXED,status UNINDEXED,body);
 CREATE TABLE IF NOT EXISTS context_keys(run TEXT,pos INTEGER,context TEXT,namespace TEXT,unit TEXT,PRIMARY KEY(run,pos));
 CREATE INDEX IF NOT EXISTS scope_peers ON context_keys(context);
 CREATE TABLE IF NOT EXISTS standing(root TEXT PRIMARY KEY,channel TEXT,state TEXT,current TEXT,revision INTEGER,dirty INTEGER,reason TEXT,next INTEGER,settings TEXT);
 CREATE INDEX IF NOT EXISTS needs ON standing(channel,state);
 CREATE INDEX IF NOT EXISTS rotation ON standing(state,dirty,next);
 CREATE TABLE IF NOT EXISTS work(id TEXT PRIMARY KEY, root TEXT, token TEXT, revision INTEGER, state TEXT, decision TEXT, UNIQUE(root,token));
 CREATE INDEX IF NOT EXISTS prior_work ON work(root,revision);
 CREATE TABLE IF NOT EXISTS dependencies(run TEXT,source TEXT,kind TEXT,PRIMARY KEY(run,source,kind));
 CREATE INDEX IF NOT EXISTS reverse_links ON dependencies(source);
 CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY,run TEXT,step INTEGER,start INTEGER,until INTEGER,ms INTEGER,outcome TEXT);
 CREATE INDEX IF NOT EXISTS claim ON attempts(run,step,outcome);
 CREATE TABLE IF NOT EXISTS source_uses(run TEXT,digest TEXT,PRIMARY KEY(run,digest));
 CREATE INDEX IF NOT EXISTS withdrawal ON source_uses(digest);
 CREATE TABLE IF NOT EXISTS denied(digest TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS decisions(root TEXT, at INTEGER,note TEXT);
 `)
  const graph = network(db, get, { backward, reactivate, transfer, off })
  if (!off)
    db.exec(
      "DELETE FROM coverage WHERE status='indexed' AND run NOT IN (SELECT run FROM profiled) AND run IN (SELECT id FROM runs WHERE json_extract(record,'$.status') NOT IN ('queued','waiting'))",
    )
  function coverage() {
    const counts = {
      total: sql('SELECT count(*) n FROM runs').get().n,
      indexed: 0,
      failed: 0,
      excluded: 0,
    }
    for (const x of sql('SELECT status,count(*) n FROM coverage GROUP BY status').all())
      counts[x.status] = x.n
    return { ...counts, pending: counts.total - counts.indexed - counts.failed - counts.excluded }
  }
  function record(root, note) {
    sql('INSERT INTO decisions VALUES(?,?,?)').run(root, clock(), note)
    sql(
      'DELETE FROM decisions WHERE root=? AND rowid NOT IN (SELECT rowid FROM decisions WHERE root=? ORDER BY rowid DESC LIMIT 30)',
    ).run(root, root)
  }
  function link(run, source, kind) {
    if (source !== run)
      sql('INSERT OR IGNORE INTO dependencies VALUES(?,?,?)').run(run, source, kind)
  }
  function track(r) {
    if (off || r.visibility !== 'local') return
    for (const s of originals(r))
      sql('INSERT OR IGNORE INTO source_uses VALUES(?,?)').run(r.id, s.sha256)
    if (r.parent && !r.imported) link(r.id, r.parent, 'fork')
    if (r.series) link(r.id, r.series.previous, 'replaces')
    for (const ref of r.assembly?.inputs || r.lineage?.inputs || [])
      link(
        r.id,
        ref.run,
        r.lineage?.report?.kind === 'method' && ref.run !== r.series?.root
          ? 'method'
          : ref.source.kind === 'Correction' || ref.source.locator.startsWith('OE1|patch|')
            ? 'correction'
            : 'input',
      )
    for (const ref of r.assembly?.methods || []) link(r.id, ref.run, 'method')
  }
  function originals(r) {
    return [
      ...r.sources,
      ...(r.intake ? [r.intake] : []),
      ...[
        ...(r.assembly?.inputs || []),
        ...(r.assembly?.methods || []),
        ...(r.series?.earlierInputs || []),
      ].map((ref) => ref.source),
    ]
  }
  function index(r, rebuilding = false) {
    track(r)
    if (
      off ||
      (!terminal(r) &&
        !r.sources.some((x) => x.locator.startsWith('OE1|') || x.kind === 'Correction'))
    )
      return
    const stamp = digest(r)
    if (sql('SELECT stamp FROM coverage WHERE run=?').get(r.id)?.stamp === stamp) return
    clearIndex(r.id)
    sql('INSERT INTO coverage VALUES(?,?,?)').run(
      r.id,
      r.visibility === 'local' ? 'indexed' : 'excluded',
      stamp,
    )
    if (r.visibility !== 'local') return
    // Held-out examples belong only to the originating test.
    if (r.problem?.proposal?.goal === 'induce' || r.plan.method === 'figure') return
    graph.index(r)
    const body = [
      r.question,
      r.reason,
      ...r.rules,
      r.assembly?.prediction.claim,
      r.assembly?.prediction.rival,
      r.assembly?.prediction.rule,
      ...r.steps.flatMap((s) => [s.observation, s.next, s.artifact.protocol?.claim]),
      ...r.sources.flatMap((s) => [s.label, s.locator, s.text]),
    ]
      .filter(Boolean)
      .join('\n')
    sql('INSERT INTO scientific VALUES(?,?,?)').run(r.id, r.status, body)
    const add = (i, s, channel, role, v, family) => {
      if (sql('SELECT 1 FROM denied WHERE digest=?').get(s.sha256)) return
      const same = sql(
        'SELECT 1 FROM material WHERE channel=? AND role=? AND edition=? AND digest=? LIMIT 1',
      ).get(channel, role, v, s.sha256)
      sql('INSERT OR IGNORE INTO material VALUES(?,?,?,?,?,?,?)').run(
        r.id,
        i,
        channel,
        role,
        v,
        s.sha256,
        family,
      )
      if (!same && reactivate && !rebuilding && channel !== 'method') {
        sql("UPDATE standing SET dirty=1 WHERE channel=? AND root!=? AND state!='stopped'").run(
          channel,
          r.id,
        )
      }
    }
    if (r.imported) return
    if ((r.assembly || r.lineage) && (!r.intake || r.imported)) return
    if (r.status === 'complete' && !r.imported && !r.parent && r.sources.length === 2) {
      for (const [i, s] of r.sources.entries())
        if (s.text.includes('\n') && s.text.split('\n')[0].includes(',')) {
          const j = 1 - i
          add(j, r.sources[j], 'procedure:' + s.sha256, 'context', 1, s.sha256)
        }
    }
    const inputs = r.intake ? [r.intake] : r.sources
    for (const [i, s] of inputs.entries()) {
      if (['Prior computation', 'Derived table'].includes(s.kind)) continue
      if (
        r.plan.method === 'coverage' &&
        r.status === 'complete' &&
        !r.parent &&
        !r.imported &&
        i === 0 &&
        s.kind === 'Correction' &&
        /^Hours revision [a-f0-9]{64}$/.test(s.locator)
      ) {
        const id = s.locator.slice(-64)
        add(i, s, 'hours:' + id, 'replacement', 1, id)
        continue
      }
      const target = /^Series revision ([a-f0-9]{64})$/.exec(s.locator)
      if (
        target &&
        r.plan.study &&
        r.plan.method === 'outlook' &&
        s.kind === 'Correction' &&
        r.status === 'complete' &&
        !r.parent &&
        !r.imported
      ) {
        add(i, s, 'series:' + target[1], 'replacement', 1, target[1])
        continue
      }
      let info
      try {
        info = describe(s)
      } catch {
        continue
      }
      if (info) {
        add(i, s, info.channel, info.role, info.version, info.family)
        sql('INSERT INTO context_keys VALUES(?,?,?,?,?)').run(
          r.id,
          i,
          digest([...info.scope.slice(0, 3), info.scope[5]]),
          info.scope[3],
          info.scope[4],
        )
      } else if (
        i === 0 &&
        r.status === 'complete' &&
        r.plan.method === 'matched' &&
        r.steps.at(-1).artifact.reversed
      )
        add(i, s, 'method', 'reversal', 1, s.sha256)
      else if (
        (s.kind === 'Correction' ||
          (r.status === 'complete' && !r.parent && !r.imported && /Edition \d+\.$/.test(s.text))) &&
        /zero codes count|valid shutdown|marked 0 (?:is|are) (?:missing telemetry|outside operating days)/i.test(
          s.text,
        )
      ) {
        const m = /^([A-Z]+\d+)\s.+\bEdition (\d+)\./.exec(s.text)
        if (m) add(i, s, 'register:' + m[1], 'correction', Number(m[2]), m[1])
      }
    }
  }
  function clearIndex(id) {
    graph.clear(id)
    for (const table of ['coverage', 'scientific', 'material', 'context_keys'])
      sql('DELETE FROM ' + table + ' WHERE run=?').run(id)
  }
  function pending() {
    if (off) return null
    return sql(
      "SELECT id FROM runs LEFT JOIN coverage c ON id=c.run WHERE c.run IS NULL AND coalesce(json_extract(record,'$.status'),'broken') NOT IN ('queued','waiting') ORDER BY runs.rowid LIMIT 1",
    ).get()?.id
  }
  function sources(channel) {
    const refs = []
    for (const m of sql(
      `SELECT * FROM (SELECT *,row_number() OVER (PARTITION BY role,edition,digest ORDER BY run,pos) AS n FROM material WHERE channel=?) WHERE n=1 ORDER BY edition DESC,digest,run,pos LIMIT ?`,
    ).all(channel, limit + 1)) {
      const r = get(m.run)
      if (
        !r ||
        r.visibility !== 'local' ||
        digest(r) !== sql('SELECT stamp FROM coverage WHERE run=?').get(r.id)?.stamp
      )
        continue
      const source = r.intake || r.sources[m.pos]
      if (source.sha256 === m.digest) refs.push({ ...reference(r, m.pos), source })
    }
    return refs
  }
  function select(anchor, history = true) {
    const first = describe(anchor.source)
    const refs = [
      anchor,
      ...(history
        ? sources(first.channel).filter(
            (ref) =>
              (backward || ref.learned > anchor.learned) &&
              !sql(
                'WITH RECURSIVE ancestor(run) AS (SELECT source FROM dependencies WHERE run=? UNION SELECT source FROM dependencies JOIN ancestor ON dependencies.run=ancestor.run) SELECT 1 FROM ancestor WHERE run=?',
              ).get(ref.run, anchor.run),
          )
        : []),
    ]
    if (refs.length > limit + 1) throw Error('Too many source revisions. Narrow the collection.')
    const parts = refs.map((ref) => ({ ref, ...describe(ref.source) }))
    const latest = (role) => {
      const all = parts.filter((x) => x.role === role).sort((a, b) => b.version - a.version)
      if (!all.length) return null
      const top = all.filter((x) => x.version === all[0].version)
      if (unique(top.map((x) => x.ref)).length > 1)
        throw Error('Conflicting copies of the same edition. Supply a later edition.')
      return all[0]
    }
    const base = latest('measure')
    const patches = parts
      .filter((x) => x.role === 'patch' && x.version > base.version)
      .sort((a, b) => a.version - b.version)
    const inputs = [base.ref]
    for (const patch of patches) {
      const last = inputs.at(-1)
      if (
        patch.ref.source.sha256 === last.source.sha256 &&
        patch.ref.source.locator === last.source.locator
      )
        continue
      inputs.push(patch.ref)
    }
    const condition = latest('condition')
    if (condition) inputs.push(condition.ref)
    const methods =
      history && backward && transfer
        ? unique(sources('method'))
            .filter((x) => x.run !== anchor.run)
            .slice(0, 2)
        : []
    return build(inputs, methods)
  }
  function initial(r) {
    if (
      off ||
      r.imported ||
      r.visibility !== 'local' ||
      r.sources.length !== 1 ||
      r.plan.method !== 'table' ||
      !r.sources[0].locator.startsWith('OE1|measure|')
    )
      return
    r.intake = r.sources[0]
    const anchor = { ...reference(r, 0), record: digest(r.intake) }
    let result
    try {
      result = select(anchor, backward)
    } catch {
      result = build([anchor])
    }
    Object.assign(
      r,
      directive({
        ...r,
        plan: {
          ...r.plan,
          method: result.recipe.conditionEdition ? 'matched' : 'table',
          group: 2,
          value: 3,
        },
        sources: [result.source],
      }),
      { assembly: result.recipe },
    )
  }
  function standing(id) {
    return sql('SELECT * FROM standing WHERE root=?').get(id)
  }
  function work(id) {
    return sql('SELECT * FROM work WHERE id=?').get(id)
  }
  function bind(r) {
    if (off || r.imported || r.visibility !== 'local' || r.plan.mode === 'once' || work(r.id))
      return
    const a = r.assembly
    const procedure = r.problem?.proposal
    const channel =
      r.plan.method === 'coverage'
        ? 'hours:' + r.sources[0].sha256
        : procedure?.goal === 'optimize' && procedure.source !== undefined
          ? 'procedure:' + r.sources[procedure.source].sha256
          : null
    const protocol = {
      operator:
        r.plan.method === 'coverage'
          ? 'hours/1'
          : r.plan.study && r.plan.method === 'outlook'
            ? 'series/1'
            : channel
              ? 'procedure/1'
              : a
                ? 'compare/1'
                : r.plan.method === 'research'
                  ? 'register/1'
                  : 'connection/1',
      claim: a?.prediction.claim || r.rules[0],
      rival: a?.prediction.rival || r.rules[1],
      test: a?.prediction.rule || r.rules[2],
      trigger:
        r.plan.method === 'coverage'
          ? 'Explicit correction to the current hourly table with unchanged units and dates'
          : r.plan.study && r.plan.method === 'outlook'
            ? 'Explicit replacement with unchanged date range and units'
            : channel
              ? 'The same reviewed table with a revised transition measurement'
              : a
                ? 'A condition or revised measurement in this collection'
                : r.plan.method === 'research'
                  ? 'A versioned notice for the register'
                  : 'New linked evidence, conflicts or a transferable test',
      collection: a?.scope || null,
    }
    const settings = {
      version: 1,
      protocol,
      question: r.question,
      problem: r.problem || null,
      mode: r.plan.mode,
      scope: 'local archive',
      network: false,
      runSeconds: r.plan.seconds,
      totalSeconds: r.plan.seconds * 8,
      maxRevisions: 8,
      policy: protocol.operator,
      stop: 'Stop manually or after eight revisions or the cumulative time limit.',
    }
    sql('INSERT OR IGNORE INTO standing VALUES(?,?,?,?,?,?,?,?,?)').run(
      r.id,
      channel || a?.channel || 'unmapped:' + r.id,
      'running',
      null,
      0,
      0,
      'Checking the first result',
      clock() + 3600000,
      JSON.stringify(settings),
    )
    sql('INSERT OR IGNORE INTO work VALUES(?,?,?,?,?,?)').run(
      r.id,
      r.id,
      a ? keyOf(a) : digest(r.sources),
      1,
      'running',
      'Initial comparison',
    )
  }
  function finish(r) {
    if (off) return
    const w = work(r.id)
    if (!w || w.state !== 'running') return
    if (r.status === 'failed' || r.status === 'stopped') {
      sql('UPDATE standing SET state=?,reason=? WHERE root=?').run(
        r.status === 'failed' ? 'paused' : 'stopped',
        r.reason || 'Work stopped',
        w.root,
      )
      return
    }
    if (r.status !== 'complete') return
    const t = r.steps[1]?.artifact.trace
    const dataset = t?.crosswalk?.code || t?.route?.dataset
    const series = r.plan.study && r.plan.method === 'outlook'
    const wake =
      r.plan.method === 'coverage'
        ? 'Waiting for a correction to these dates and operating hours.'
        : series
          ? 'Waiting for a corrected series with the same units and dates.'
          : r.assembly
            ? r.assembly.conditionEdition
              ? 'Waiting for a corrected measurement or condition.'
              : 'Waiting for a condition per key in the same collection.'
            : dataset
              ? 'Waiting for a versioned correction to ' + dataset + '.'
              : 'Watching for connected evidence. ' + r.steps.at(-1).next
    sql("UPDATE work SET state='accepted' WHERE id=?").run(r.id)
    sql(
      "UPDATE standing SET state='sleeping',current=?,revision=?,reason=?,channel=coalesce(?,channel),next=? WHERE root=?",
    ).run(
      r.id,
      w.revision,
      wake,
      r.plan.method === 'coverage'
        ? 'hours:' + r.sources[0].sha256
        : series
          ? 'series:' + r.sources[0].sha256
          : dataset
            ? 'register:' + dataset
            : null,
      clock() + 3600000,
      w.root,
    )
    record(w.root, w.decision + ' · ' + wake)
    if (
      (series ||
        dataset ||
        (backward && standing(w.root).channel.startsWith('procedure:')) ||
        graph.links(w.root).some((x) => x.action)) &&
      w.revision === 1
    )
      sql('UPDATE standing SET dirty=1 WHERE root=?').run(w.root)
  }
  function proposal(d) {
    const root = get(d.root),
      current = get(d.current)
    if (!root || !current) return
    for (const run of [root, current]) {
      if (
        sql("SELECT stamp FROM coverage WHERE run=? AND status='indexed'").get(run.id)?.stamp !==
        digest(run)
      )
        throw Error('Archive verification pending or failed.')
    }
    if (d.channel.startsWith('hours:')) {
      const previous = current.sources[0]
      const hits = unique(sources(d.channel)).filter((x) => correction(previous, x.source))
      if (!hits.length) return
      if (hits.length > 1)
        throw Error('Conflicting hourly corrections. Review the source editions before continuing.')
      const x = hits[0]
      return {
        token: digest([d.channel, current.id, x.source.sha256]),
        lineage: { version: 'hours/1', previous, inputs: [x] },
        sources: [x.source, ...current.sources.slice(1)],
        method: 'coverage',
        decision:
          'Only the hourly table changed. Recheck the same comparison and preserve the earlier prediction.',
      }
    }
    if (d.channel.startsWith('series:')) {
      const previous = current.sources[0]
      const hits = unique(sources(d.channel)).filter((x) => replaces(previous, x.source))
      if (!hits.length) return
      if (hits.length > 1)
        throw Error(
          'Conflicting series replacements. Resolve the source editions before continuing.',
        )
      const x = hits[0]
      return {
        token: digest([d.channel, current.id, x.source.sha256]),
        lineage: { version: 'series/1', previous, inputs: [x] },
        sources: [x.source],
        method: 'outlook',
        decision: 'Recalculate the forecast from the corrected observations.',
      }
    }
    if (d.channel.startsWith('procedure:')) {
      const p = root.problem.proposal
      if (root.sources.length > 2 || p.costs?.length > 1) return
      const anchor = reference(root, p.source)
      const changes = []
      for (const ref of sources(d.channel)) {
        const peer = get(ref.run)
        if (
          !peer ||
          peer.imported ||
          peer.parent ||
          peer.lineage ||
          peer.status !== 'complete' ||
          peer.id === root.id ||
          !peer.sources.some((s) => s.sha256 === anchor.source.sha256)
        )
          continue
        if (ref.learned <= current.created && (!backward || !p.issue || current.id !== root.id))
          continue
        const inputs = [anchor, ref]
        const revised = inputs.map((x) => x.source)
        const next = directive({ ...root, sources: revised }).problem.proposal
        if (
          next.issue ||
          next.costs?.length !== 1 ||
          next.costs[0] === current.problem.proposal.costs?.[0] ||
          next.strict !== p.strict ||
          next.primary !== p.primary ||
          digest(next.scale) !== digest(p.scale)
        )
          continue
        changes.push({
          method: 'procedure',
          sources: revised,
          lineage: { version: 'procedure-source/1', inputs },
          token: digest([d.channel, current.id, ref.source.sha256]),
          decision:
            'Same table. Transition time changed from ' +
            (current.problem.proposal.costs?.[0] ?? 'unknown') +
            ' to ' +
            next.costs[0] +
            ' minutes. Recheck the objective.',
        })
      }
      if (changes.length > 1)
        throw Error(
          'Competing transition measurements. Review the latest value before applying it.',
        )
      return changes[0]
    }
    if (root.assembly) {
      const { source, recipe } = select({
        ...reference(root, 0),
        source: root.intake,
        record: digest(root.intake),
      })
      return {
        token: keyOf(recipe),
        assembly: recipe,
        sources: [source],
        method: recipe.conditionEdition ? 'matched' : 'table',
        decision: explainRevision(current.assembly.inputs, recipe),
      }
    }
    if (!d.channel.startsWith('register:')) return graph.propose(root, current)
    if (d.channel.startsWith('register:')) {
      const prior = new Set(root.sources.map((x) => x.sha256))
      const inputs = unique(sources(d.channel)).filter((x) => !prior.has(x.source.sha256))
      if (!inputs.length) return
      if (root.sources.length + inputs.length > 10)
        throw Error('Too many notices. Review the register and select the relevant editions.')
      const sourcesNow = [...root.sources, ...inputs.map((x) => x.source)]
      return {
        token: digest(sourcesNow),
        lineage: {
          version: 'register/1',
          inputs: [...root.sources.map((s, i) => reference(root, i)), ...inputs],
        },
        sources: sourcesNow,
        method: 'research',
        decision: 'Recheck the referenced register against a later coverage notice.',
      }
    }
  }
  function schedule(save, eligible) {
    if (off || !reactivate) return false
    const d = sql(
      "SELECT * FROM standing WHERE state='sleeping' AND (dirty=1 OR next<=?) ORDER BY dirty DESC,next LIMIT 1",
    ).get(clock())
    if (!d) return false
    const settings = JSON.parse(d.settings)
    const reason = eligible(settings.mode)
    if (reason) {
      sql('UPDATE standing SET next=?,dirty=0,reason=? WHERE root=?').run(
        clock() + 60000,
        reason,
        d.root,
      )
      return false
    }
    sql('UPDATE standing SET next=?,dirty=0 WHERE root=?').run(clock() + 3600000, d.root)
    if (d.revision >= settings.maxRevisions) {
      sql("UPDATE standing SET state='paused',reason='Revision limit reached' WHERE root=?").run(
        d.root,
      )
      return true
    }
    let p
    try {
      p = proposal(d)
    } catch (e) {
      sql('UPDATE standing SET reason=? WHERE root=?').run(e.message, d.root)
      record(d.root, e.message)
      return true
    }
    if (!p || sql('SELECT 1 FROM work WHERE root=? AND token=?').get(d.root, p.token)) {
      const prior = get(d.current)
      const need = prior?.assembly
        ? prior.assembly.conditionEdition
          ? 'a different measurement or condition edition'
          : 'one condition for each key'
        : prior?.steps.at(-1)?.next
      sql('UPDATE standing SET reason=? WHERE root=?').run(
        'Checked local history. No new eligible test.' + (need ? ' Next · ' + need : ''),
        d.root,
      )
      return true
    }
    const base = get(d.root)
    const child = {
      id: randomUUID(),
      created: new Date(clock()).toISOString(),
      revision: base.revision,
      environment: base.environment,
      visibility: 'local',
      parent: null,
      model: null,
      imported: null,
      status: 'queued',
      steps: [],
      // A local revision checks its new evidence without inheriting the original web query.
      ...directive({
        ...base,
        plan: { ...base.plan, method: p.method, search: undefined },
        sources: p.sources,
      }),
      series: {
        number: d.revision + 1,
        root: d.root,
        previous: d.current,
        reason: p.decision,
        previousHash: digest(get(d.current)),
        ...(p.assembly ? { earlierInputs: get(d.current).assembly.inputs } : {}),
      },
      ...(p.assembly ? { assembly: p.assembly } : { lineage: p.lineage }),
    }
    sql('INSERT INTO work VALUES(?,?,?,?,?,?)').run(
      child.id,
      d.root,
      p.token,
      d.revision + 1,
      'running',
      p.decision,
    )
    sql("UPDATE standing SET state='running',reason=? WHERE root=?").run(
      'Awaiting review · ' + p.decision,
      d.root,
    )
    child.accepted = accepted(child)
    save(child)
    return true
  }
  function status(id) {
    if (off) return null
    const w = work(id)
    if (!w) return null
    const d = standing(w.root)
    const rejected =
      sql(`SELECT DISTINCT b.run, CASE WHEN b.namespace!=a.namespace THEN 'Different key namespace' ELSE 'Different unit' END reason
      FROM context_keys a JOIN context_keys b ON a.context=b.context
      WHERE a.run=? AND (a.namespace!=b.namespace OR a.unit!=b.unit) ORDER BY b.run LIMIT 5`).all(
        d.root,
      )
    const spent = sql(
      'SELECT coalesce(sum(ms),0) ms FROM attempts JOIN work ON attempts.run=work.id WHERE root=?',
    ).get(d.root).ms
    return {
      ...d,
      rejected,
      spent,
      settings: JSON.parse(d.settings),
      view: w.revision,
      history: sql(
        "SELECT id,revision,decision,state FROM work WHERE root=? AND state!='stale' ORDER BY revision",
      ).all(w.root),
      events: sql('SELECT at,note FROM decisions WHERE root=? ORDER BY rowid DESC LIMIT 6').all(
        w.root,
      ),
    }
  }
  function control(id, action) {
    const w = work(id)
    const d = w && standing(w.root)
    if (
      !d ||
      d.state === 'stopped' ||
      (!d.current && d.revision > 0 && action === 'resume') ||
      !['pause', 'resume', 'stop'].includes(action)
    )
      throw Error('Unavailable directive')
    const active = sql("SELECT id FROM work WHERE root=? AND state='running'").get(w.root)
    const state =
      action === 'resume'
        ? active
          ? 'running'
          : 'sleeping'
        : action === 'pause'
          ? 'paused'
          : 'stopped'
    sql('UPDATE standing SET state=?,dirty=1,reason=? WHERE root=?').run(
      state,
      'Directive ' + state,
      w.root,
    )
    record(w.root, 'Directive ' + state)
    return active?.id
  }
  function stale(r) {
    const w = work(r.id)
    if (!w) return false
    const d = standing(w.root)
    if (d.state !== 'running' || w.state !== 'running') return true
    if (!d.dirty || w.revision === 1) return false
    try {
      if (proposal(d)?.token === w.token) return false
    } catch {}
    sql("UPDATE work SET state='stale' WHERE id=?").run(r.id)
    sql(
      "UPDATE standing SET state='sleeping',dirty=1,reason='Obsolete inputs. Rechecking.' WHERE root=?",
    ).run(w.root)
    return true
  }
  function nearby(r) {
    if (off) return []
    const words = [...new Set(r.question.toLowerCase().match(/[\p{L}\p{N}]{5,}/gu) || [])].slice(
      0,
      8,
    )
    if (!words.length) return []
    return sql(
      "SELECT run,status,snippet(scientific,2,'','','…',12) AS excerpt FROM scientific WHERE scientific MATCH ? AND run!=? ORDER BY rank LIMIT 3",
    ).all(words.map((x) => '"' + x + '"').join(' OR '), r.id)
  }
  function checkRefs(r) {
    const refs = [
      ...(r.assembly?.inputs || r.lineage?.inputs || []),
      ...(r.assembly?.methods || []),
    ]
    for (const x of refs) {
      const src = get(x.run)
      const s = src?.intake || src?.sources[x.position]
      if (
        (r.lineage?.version === 'procedure-source/1' &&
          !src?.sources.some((row) => row.sha256 === r.sources[0].sha256)) ||
        !s ||
        src.visibility !== 'local' ||
        sql("SELECT 1 FROM coverage WHERE run=? AND status='failed'").get(x.run) ||
        digest(s) !== digest(x.source) ||
        (x.record !== digest(src) && x.record !== digest(s))
      )
        throw Error('A selected input is missing or changed.')
    }
    if (r.series) {
      const prev = get(r.series.previous)
      if (
        !prev ||
        prev.visibility !== 'local' ||
        (r.lineage?.version === 'hours/1' &&
          (digest(r.lineage.previous) !== digest(prev.sources[0]) ||
            digest(r.sources.slice(1)) !== digest(prev.sources.slice(1)) ||
            r.plan.window !== prev.plan.window)) ||
        (r.lineage?.version === 'series/1' &&
          digest(r.lineage.previous) !== digest(prev.sources[0])) ||
        prev.question !== r.question ||
        digest(prev) !== r.series.previousHash ||
        (r.assembly && digest(prev.assembly.inputs) !== digest(r.series.earlierInputs)) ||
        r.series.root !== (prev.series?.root || prev.id) ||
        r.series.number !== (prev.series?.number || 1) + 1
      )
        throw Error('Earlier claim is unavailable.')
    }
    return refs.length
  }
  function summary() {
    return {
      coverage: coverage(),
      connections: off
        ? []
        : sql(
            "SELECT a,b,kind,detail FROM connections WHERE kind!='analogy' ORDER BY rowid DESC LIMIT 8",
          )
            .all()
            .flatMap((x) => {
              const source = get(x.a)
              return source
                ? [
                    {
                      id: x.a,
                      peer: x.b,
                      question: source.question,
                      reason: JSON.parse(x.detail).report.reason,
                      kind: x.kind,
                    },
                  ]
                : []
            }),
      directives: sql(
        "SELECT s.root,s.current,s.state,s.reason,s.revision,s.dirty,json_extract(s.settings,'$.question') question,w.decision FROM standing s LEFT JOIN work w ON w.id=s.current ORDER BY s.rowid DESC LIMIT 100",
      ).all(),
    }
  }
  return {
    connections: graph.links,
    originals,
    checkRefs,
    index,
    bind,
    finish,
    initial,
    pending,
    clearIndex,
    control,
    summary,
    schedule,
    status,
    nearby,
    stale,
    work,
    standing,
    exclude(id) {
      clearIndex(id)
      sql("INSERT INTO coverage VALUES(?,'failed','')").run(id)
    },
    rebuild() {
      db.exec(
        'DELETE FROM profiled;DELETE FROM cues;DELETE FROM connections;DELETE FROM scientific;DELETE FROM material;DELETE FROM context_keys;DELETE FROM coverage;',
      )
    },
    record,
    link,
  }
}
