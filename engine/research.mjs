// Controlled joins over reviewed extracts. Source prose is data, never an instruction.
import { planChecks } from './governor.mjs'
import { requirements } from './context.mjs'
import { DatabaseSync } from 'node:sqlite'
const words = (text) => [...new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])]
const terms = (text) =>
  words(text)
    .filter(
      (w) =>
        w.length > 1 &&
        !/^(the|from|that|with|what|which|after|before|did|and|how|are|does|was|has|since|last|this|for|have|our|its|per|change|changed|says|clip|evidence|support|checked|that|when|into|more|than|about|can|not|only|their|why|there|where|between|any|could|would|should|all|over|while)$/.test(
          w,
        ),
    )
    .slice(0, 24)
const ids = (text) => [...new Set(text.match(/\b[A-Z]{1,8}\d[\dA-Z-]{0,12}\b/g) || [])]
const number = (x) => Number(x.toFixed(5))
const pretty = (x) => Number(x.toFixed(2))
const signed = (x) => (x > 0 ? '+' : '') + number(x) + '%'
const ask = (t) => t.map((w) => '"' + w.replaceAll('"', '""') + '"').join(' OR ')
export function indexSources(sources) {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE VIRTUAL TABLE passages USING fts5(body,idx UNINDEXED)')
  const insert = db.prepare('INSERT INTO passages VALUES(?,?)')
  sources.forEach((s, i) => {
    if (!/^Dataset,Window,Row,/i.test(s.text)) insert.run(s.text, i)
  })
  const search = db.prepare(
    'SELECT idx FROM passages WHERE passages MATCH ? ORDER BY bm25(passages),idx LIMIT 10',
  )
  return {
    find: (query) => (query ? search.all(query).map((x) => x.idx) : []),
    close: () => db.close(),
  }
}
function readings(src) {
  const [head, ...lines] = src.text.trim().split(/\r?\n/)
  const unit = head.match(/^Dataset,Window,Row,([^,]{1,30})$/i)?.[1]
  if (!unit || lines.length > 180 || !lines.length) return
  const rows = lines.map((line, i) => {
    const [dataset, window, id, v, ...rest] = line.split(',')
    if (
      !/^[A-Z]{1,8}\d[\dA-Z-]{0,12}$/.test(dataset) ||
      !/^[-\w]{1,20}$/.test(window) ||
      !/^\d+$/.test(id) ||
      !/^\d+(?:\.\d+)?$/.test(v) ||
      +v > 1e9 ||
      rest.length
    )
      return null
    return { dataset, window, id: +id, value: +v, line: i + 2 }
  })
  if (rows.some((x) => !x || x.dataset !== rows[0].dataset)) return
  const windows = [...new Set(rows.map((x) => x.window))]
  if (
    windows.length !== 2 ||
    windows.some((w) => rows.filter((x) => x.window === w).some((x, j) => x.id !== j + 1))
  )
    return
  return { unit, rows, windows, dataset: rows[0].dataset }
}
const family = (s, i, sources) => {
  const text = s.text.toLowerCase()
  const normalized = new Set(words(text))
  for (let j = 0; j < i; j++) {
    const old = sources[j],
      a = words(old.text)
    const overlap = a.filter((w) => normalized.has(w)).length
    if (
      text === old.text.toLowerCase() ||
      (overlap >= 4 &&
        overlap / Math.min(a.length, normalized.size) >= 0.55 &&
        /\b(from|per|based on|according to)\b.*\b(clip|video|release|report)\b/i.test(text))
    )
      return j
  }
  return i
}
export function discover(
  question,
  sources,
  {
    learn = false,
    adapt = true,
    rerank = true,
    limit = 6,
    integrated = false,
    strategy = 'greedy',
    seed = 17,
    seconds = 60,
  } = {},
  given,
) {
  if (integrated)
    sources = sources.map((s) =>
      /Generated summary|Prior computation|Model inference|Derived table/i.test(s.kind)
        ? { ...s, text: '' }
        : s,
    )
  const index = given || indexSources(sources)
  const log = [],
    seen = new Set(),
    found = new Set()
  function find(tokens) {
    const q = ask(tokens)
    if (!q || seen.has(q) || log.length >= limit) return []
    seen.add(q)
    const result = index.find(q)
    log.push({ q, result })
    result.forEach((x) => found.add(x))
    return result
  }
  try {
    const ranked = find(terms(question))
    const roots = ranked
      .filter((i, k) => !rerank || family(sources[i], i, sources) === i)
      .slice(0, 3)
    const tables = sources.map(readings)
    const candidates = []
    // Word overlap in "meter" or "flow" alone is insufficient when the
    // directive names a site. Match a proper name at the beginning of a phrase.
    const anchors = Array.from(question.matchAll(/\b[A-Z][a-z]{2,}(?: [A-Z][a-z]{2,})*\b/g), (m) =>
      m[0].split(' ')[0].toLowerCase(),
    ).filter((w) => terms(question).includes(w))
    for (const i of roots) {
      const text = sources[i].text
      if (anchors.length && !anchors.some((w) => words(text).includes(w))) continue
      if (/\b(never|not|obsolete|wrong|unrelated)\b/i.test(text)) continue
      if (
        !adapt ||
        !/(?:meter|sensor|station|reader|probe|logger|gauge|device)\s+[A-Z]+\d/i.test(text)
      )
        continue
      const meter = text.match(
        /(?:meter|sensor|station|reader|probe|logger|gauge|device)\s+([A-Z]+\d[\dA-Z-]*)\b/i,
      )[1]
      const other = find([meter])
      for (const j of other) {
        if (j === i || !ids(sources[j].text).includes(meter)) continue
        const match = sources[j].text.match(
          /\b(?:register|data|records|totals|readings|archive|dataset)\b[^.\n]{0,55}?\b([A-Z]+\d[\dA-Z-]*)\b/,
        )
        if (!match) continue
        const dataset = match[1]
        if (
          dataset === meter ||
          !sources[j].text.startsWith(meter + ' ') ||
          /\b(not|never|unrelated|incorrect|obsolete)\b/i.test(sources[j].text)
        )
          continue
        for (const [index, t] of tables.entries()) {
          if (
            !t ||
            t.dataset !== dataset ||
            !t.windows.every(
              (w) =>
                words(text).includes(w.toLowerCase()) ||
                words(sources[j].text).includes(w.toLowerCase()),
            )
          )
            continue
          const keys = words(text + ' ' + sources[j].text)
          if (keys.indexOf(t.windows[0].toLowerCase()) >= keys.indexOf(t.windows[1].toLowerCase()))
            continue
          if (
            candidates.some((c) => c.table === index && c.dataset === dataset && c.meter === meter)
          )
            continue
          candidates.push({ site: i, register: j, table: index, meter, dataset })
        }
      }
    }
    const route = candidates.length === 1 ? candidates[0] : null
    let quality = [],
      crosswalk = null,
      pendingLink = false
    if (route) {
      found.add(route.table)
      const table = tables[route.table]
      const relevant = find([route.dataset]).filter((i) =>
        ids(sources[i].text).includes(route.dataset),
      )
      const links = relevant.filter((i) =>
        new RegExp(
          '^' +
            route.dataset +
            ' (?:quality|coverage|status) (?:codes|flags) (?:use|refer to) (?:bulletin |notice )?[A-Z]+\\d+\\.?$',
        ).test(sources[i].text.trim()),
      )
      quality = relevant.filter(
        (i) =>
          sources[i].text.startsWith(route.dataset + ' ') &&
          /\b(zero|0|missing|shutdown|telemetry|correction)\b/i.test(sources[i].text),
      )
      pendingLink = links.length > 0
      if (learn && links.length === 1 && table.rows.some((x) => x.value === 0)) {
        const link = links[0],
          code = ids(sources[link].text)[1]
        if (code && code !== route.dataset) {
          crosswalk = { link, code }
          const results = find([code])
          pendingLink = !results.some((i) => sources[i].text.startsWith(code + ' '))
          quality.push(
            ...results.filter(
              (i) =>
                sources[i].text.startsWith(code + ' ') &&
                /\b(zero|0|shutdown|missing)\b/i.test(sources[i].text),
            ),
          )
        }
      }
    }
    // Generic leads stay outside the calculation. A shared reference alone
    // cannot confer authority on an unrelated report.
    const leads = []
    if (!route && adapt) {
      for (const i of roots) {
        const keys = ids(sources[i].text).filter((k) => k.length > 2)
        if (!keys.length) continue
        for (const j of find(keys.slice(0, 4)))
          if (j !== i && !roots.includes(j) && !leads.includes(j)) leads.push(j)
      }
    }
    const reports = ranked.filter(
      (i) =>
        !ids(sources[i].text).length &&
        /\b(percent|rose|fell|higher|lower|increase|decrease)\b|%/i.test(sources[i].text),
    )
    const families = [...new Set(reports.map((i) => family(sources[i], i, sources)))]
    const conflicts = [...new Set([...ranked, ...leads])].filter((i) =>
      /\b(denied|never|not|incorrect|correction|except|however)\b/i.test(sources[i].text),
    )
    const selected = [
      ...new Set(
        [
          reports[0],
          route?.site,
          route?.register,
          route?.table,
          crosswalk?.link,
          ...quality,
          ...conflicts,
          ...roots,
          ...leads,
        ].filter(Number.isInteger),
      ),
    ]
    if (integrated && route) {
      // A primary amendment outranks prose similarity. Scan only the bounded
      // local originals, requiring the exact join key and an explicit edition.
      const keys = new Set([route.dataset, crosswalk?.code])
      for (const [i, s] of sources.entries())
        if (
          keys.has(s.text.split(/\s+/)[0]) &&
          /\bEdition \d+\.$/.test(s.text) &&
          !quality.includes(i)
        ) {
          quality.push(i)
          found.add(i)
          if (!selected.includes(i)) selected.push(i)
        }
    }
    const needs = integrated ? requirements({ route, quality, crosswalk, selected }) : []
    const inspection = integrated
      ? planChecks(
          { question, sources, plan: { seconds } },
          { needs, crosswalk },
          { strategy, seed },
        )
      : null
    return {
      ...(integrated ? { needs, inspection } : {}),
      log,
      ranked,
      roots,
      pendingLink,
      leads,
      reports,
      families,
      conflicts,
      selected: inspection ? inspection.order : selected,
      found: [...found],
      route,
      quality,
      crosswalk,
      ambiguous: candidates.length > 1,
      exhausted: log.length >= limit,
    }
  } finally {
    if (!given) index.close()
  }
}
function classify(sources, trace, t) {
  const policies = [],
    invalid = []
  for (const i of trace.quality) {
    const src = sources[i]
    const [key, ...rest] = src.text.trim().split(/\s+/)
    const body = rest.join(' ')
    const edition = Number(body.match(/\bEdition (\d+)\.?$/)?.[1])
    if (!edition || !Number.isSafeInteger(edition)) {
      invalid.push(i)
      continue
    }
    const rule = { i, key, edition }
    if (
      /^(?:zero codes count as measured days|considers 0 a valid shutdown in all rows)\. Edition \d+\.$/i.test(
        body,
      )
    ) {
      policies.push({ ...rule, valid: true })
      continue
    }
    const m = body.match(
      /^([-\w]+) rows? (\d+(?:(?:, | and )\d+)*) marked 0 (?:is|are) (?:missing telemetry|outside operating days)\.(?: Replaces edition (\d+) for these rows\.)? Edition \d+\.$/,
    )
    if (!m) {
      invalid.push(i)
      continue
    }
    const scoped = m[2].split(/, | and /).map(Number)
    if (
      !scoped.every((id) =>
        t.rows.some((r) => r.window === m[1] && r.id === id && r.value === 0),
      ) ||
      new Set(scoped).size !== scoped.length
    ) {
      invalid.push(i)
      continue
    }
    policies.push({
      ...rule,
      ...(body.includes('outside operating days') ? { closed: true } : {}),
      window: m[1],
      ids: scoped,
      replaces: Number(m[3] || 0),
    })
  }
  const editions = new Map()
  for (const x of policies) {
    const k = x.key + '-' + x.edition
    if (editions.has(k) && editions.get(k) !== sources[x.i].text) invalid.push(x.i)
    editions.set(k, sources[x.i].text)
  }
  const valid = policies.filter((x) => x.valid)
  const missing = policies.filter((x) => !x.valid)
  for (const x of missing) {
    if (
      !valid.some((y) => y.key === x.key && y.edition === x.replaces && y.edition < x.edition) ||
      valid.some((y) => y.key !== x.key || y.edition >= x.edition)
    )
      invalid.push(x.i)
  }
  const covered = t.rows.map((r) => {
    const exclude = missing.filter((x) => x.window === r.window && x.ids.includes(r.id))
    return { ...r, excluded: exclude.length > 0, basis: exclude.map((x) => x.i) }
  })
  const unknown = covered.some((r) => r.value === 0 && !r.excluded && !valid.length)
  return { policies, invalid, unknown, covered }
}
export function calculate(sources, trace) {
  const pause = (status, reason) => ({ status, reason })
  if (trace.inspection?.pending.length)
    return pause('budget', 'Required originals could not be inspected. Narrow the question.')
  if (!trace.route)
    return pause(
      trace.ambiguous || trace.conflicts.length
        ? 'conflict'
        : trace.exhausted
          ? 'budget'
          : 'unavailable',
      trace.ambiguous
        ? 'Multiple site or register links match. Narrow the scope.'
        : trace.conflicts.length
          ? 'A challenge needs review against the original account.'
          : 'No unique chain connects the question to a two-window daily register.',
    )
  if (trace.exhausted && !trace.log.some((x) => x.q === ask([trace.route.dataset])))
    return pause('budget', 'The search budget ended before checking register corrections.')
  const t = readings(sources[trace.route.table])
  if (trace.pendingLink && t.rows.some((r) => r.value === 0))
    return pause(
      'unavailable',
      'A coverage reference remains unresolved. A zero has no verified interpretation.',
    )
  const { covered, invalid, unknown, policies } = classify(sources, trace, t)
  if (invalid.length)
    return pause(
      'conflict',
      'An edition, row reference or coverage rule cannot be reconciled. Check the original register.',
    )
  if (unknown)
    return pause(
      trace.exhausted ? 'budget' : 'unavailable',
      'A zero has no verified interpretation. Find the coverage legend before calculating a mean.',
    )
  function summarize(exclude) {
    const groups = t.windows.map((window) => {
      const all = covered.filter((x) => x.window === window),
        vs = all.filter((x) => !exclude || !x.excluded)
      const sum = vs.reduce((s, x) => s + x.value, 0)
      return {
        window,
        sum: number(sum),
        n: vs.length,
        total: all.length,
        mean: vs.length ? number(sum / vs.length) : null,
      }
    })
    const [a, b] = groups
    return {
      groups,
      percent: a.mean && b.n ? number((100 * (b.sum / b.n - a.sum / a.n)) / (a.sum / a.n)) : null,
    }
  }
  const current = summarize(true),
    calendar = summarize(false)
  if (current.percent === null)
    return pause(
      'unavailable',
      'A relative change needs observations in both windows and a nonzero starting mean.',
    )
  const missed = covered.filter((x) => x.excluded)
  const closed = policies.some((x) => x.closed)
  if (closed && policies.some((x) => !x.valid && !x.closed))
    return pause('conflict', 'Check operating days and missing observations separately.')
  const cause = 'A before-and-after comparison cannot establish cause.'
  return {
    status: 'supported',
    unit: t.unit,
    policies,
    covered,
    calendar,
    current,
    missed,
    cause,
    title:
      'Observed daily output ' +
      (current.percent === 0
        ? 'was unchanged.'
        : (current.percent > 0 ? 'rose ' : 'fell ') + pretty(Math.abs(current.percent)) + '%.'),
    reason:
      (closed
        ? 'Excluding ' +
          missed.length +
          ' closed days changes the comparison from ' +
          signed(calendar.percent) +
          ' to ' +
          signed(current.percent) +
          '. The calendar total is unchanged. '
        : missed.length
          ? 'Removing ' +
            missed.length +
            ' missing readings changes the comparison from ' +
            signed(calendar.percent) +
            ' to ' +
            signed(current.percent) +
            '. The complete total for ' +
            [...new Set(missed.map((r) => r.window))].join(' and ') +
            ' remains unknown. '
          : 'All recorded days count under the available rules. ') + cause,
  }
}
export function research(run, event) {
  const { steps, sources, question, plan } = run
  const i = steps.length
  const take = (gap, prediction, observation, next, body = {}, done = false) => {
    const searches = body.trace?.log.length || 0
    const spent = searches + steps.reduce((n, x) => n + x.artifact.cost.searches, 0)
    return event(
      observation,
      next,
      {
        gap,
        prediction,
        ...body,
        cost: { searches, remainingSearches: 6 - spent, stepsLeft: done ? 0 : 5 - i },
        depends: steps.map((x) => x.id),
      },
      done,
    )
  }
  if (i === 0)
    return take(
      'Scope',
      'The reported change may describe recorded days or a real performance shift.',
      'Separate the report, the instrument record and the meaning of a zero.',
      'Locate a register and seek a correction before comparing.',
      {
        hypotheses: [
          'If coverage changed, a versioned flag will change the denominator.',
          'If performance changed, the difference should persist in complete readings under matched conditions.',
        ],
        policy:
          plan.lesson || (plan.study && plan.links !== 'direct')
            ? 'coverage-links/1'
            : 'direct-links/1',
      },
    )
  if (i === 1) {
    const trace = discover(question, sources, {
      learn: plan.lesson || (!!plan.study && plan.links !== 'direct'),
      integrated: !!plan.study,
      strategy: plan.planner,
      seconds: plan.seconds,
    })
    return take(
      'Independent records',
      'An instrument identifier may reach a register outside the question vocabulary.',
      trace.route
        ? 'Followed ' +
            trace.route.meter +
            ' to ' +
            trace.route.dataset +
            '. ' +
            trace.quality.length +
            ' coverage records found.'
        : trace.roots.length + ' candidate sources need inspection.',
      trace.route
        ? 'Open the original table and the applicable editions.'
        : 'Check for competing sources and stop if the link is missing.',
      { trace },
    )
  }
  const trace = steps[1].artifact.trace
  const result = calculate(sources, trace)
  if (i === 2 && result.status === 'supported') {
    return take(
      'Recorded comparison',
      'Keeping the original marks may reproduce the public comparison.',
      'Using every recorded day gives ' + signed(result.calendar.percent) + '.',
      'Test which zeros are measured days.',
      { calendar: result.calendar },
    )
  }
  if (i === 3) {
    return take(
      'Coverage challenge',
      'Excluding only flagged readings can change the direction.',
      result.missed.length
        ? result.missed.length +
            (result.policies.some((x) => x.closed)
              ? ' marked rows fall outside operating days.'
              : ' marked rows are missing observations.')
        : 'No recorded days were removed.',
      'Reopen the source chain and check each denominator.',
      { policy: result.policies, excluded: result.missed },
    )
  }
  const resume =
    result.status === 'supported'
      ? result.missed.length
        ? result.policies.some((x) => x.closed)
          ? 'Compare periods with the same operating schedule.'
          : 'Recover the missing readings from an independent log, then compare matched conditions.'
        : 'Compare matched periods against an unaffected instrument and check for new corrections.'
      : 'Supply a dated source linking the instrument, register, coverage rules and measurements.'
  const refs = trace.selected.map((idx) => ({ idx, sha256: sources[idx].sha256 }))
  const children = trace.log.map(({ q, result }, j) => ({
    id: 'search-' + (j + 1),
    query: q,
    found: result,
    remainingSearches: 6 - j - 1,
    scope: j ? 'identifier search' : 'question',
    gap: j
      ? 'Look for independent support or a correction.'
      : 'Locate the reported claim and its primary record.',
    status: result.length ? 'leads' : 'unavailable',
  }))
  const notes = trace.route
    ? [
        {
          id: 'link',
          evidence: [trace.route.site, trace.route.register, trace.route.table],
          kind: 'recorded identifiers',
        },
        {
          id: 'coverage',
          evidence: [...trace.quality, ...(trace.crosswalk ? [trace.crosswalk.link] : [])],
          kind: 'reported rule',
        },
        {
          id: 'comparison',
          depends: ['link', 'coverage'],
          kind: 'original computation',
          status: result.status,
        },
      ]
    : []
  return take(
    'Verification',
    'A source chain and coverage rule must support each computed change.',
    result.title || result.reason,
    resume,
    {
      result,
      refs,
      children,
      notes,
      claims: [
        { id: 'interpretation', status: result.status, depends: refs.map((x) => x.idx) },
        { id: 'cause', status: 'unavailable', depends: ['interpretation'] },
      ],
      resume,
    },
    true,
  )
}
