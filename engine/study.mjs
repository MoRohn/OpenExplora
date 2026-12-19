import { createHash } from 'node:crypto'
import { discover, calculate } from './research.mjs'
import { seal, allowance, reserve, selectAction } from './governor.mjs'
import { contextFor, coverageReview } from './context.mjs'
import { parseSeries, route } from './outlook.mjs'
import { isDeepStrictEqual as equal } from 'node:util'
const average = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
const round = (x) => (x === null ? null : +x.toFixed(5))
const assert = (v, m) => {
  if (!v) throw Error(m)
}
export const version = 'research/1'
export const designs = {
  research: [
    ['Recorded change', 'Both calendar means differ.', 'Recompute with every recorded day.'],
    [
      'Coverage changed',
      'The effect weakens or reverses under corrected coverage.',
      'Compare denominators with the excluded rows restored.',
    ],
    [
      'Shared report',
      'Independent reports repeat the same source.',
      'Remove the dominant source family and reopen the primary record.',
    ],
  ],
  outlook: [
    [
      'General gain',
      'The specialist lowers error across regimes.',
      'Look for the weakest subgroup.',
    ],
    [
      'Stable trend',
      'The gain concentrates in consistent recent changes.',
      'Route before observing the next value.',
    ],
    [
      'Aggregation effect',
      'Pooled and equally weighted subgroup comparisons disagree.',
      'Reweight the groups equally.',
    ],
  ],
}
export const routeRule = 'three-deltas/1'
export function evaluateRoute(data, rows) {
  const errors = rows.map((r, i) => {
    const selected = route(data.values.slice(i, i + 10))
    assert(
      selected === r.selected &&
        r.actual === data.values[i + 10] &&
        r.carry === data.values[i + 9] &&
        r.error === Math.abs(r.value - r.actual) &&
        r.baseError === Math.abs(r.carry - r.actual),
      'Forecast row mismatch',
    )
    const up = Number(r.actual > r.carry)
    assert(
      r.at === data.start + data.step * (i + 10) &&
        r.brier === (r.increase - up) ** 2 &&
        r.baseBrier === (r.frequency - up) ** 2,
      'Misattributed time or probability',
    )
    return {
      direction: selected ? r.brier : r.baseBrier,
      line: i + 12,
      at: r.at,
      selected,
      actual: r.actual,
      carry: r.baseError,
      specialist: r.error,
      routed: selected ? r.error : r.baseError,
    }
  })
  const stats = (xs) => ({
    n: xs.length,
    direction: average(xs.map((x) => x.direction)),
    carry: average(xs.map((x) => x.carry)),
    specialist: average(xs.map((x) => x.specialist)),
    routed: average(xs.map((x) => x.routed)),
  })
  const groups = [true, false].map((s) => ({
    ...stats(errors.filter((x) => x.selected === s)),
    name: s ? 'Consistent' : 'Other',
  }))
  const pooled = stats(errors),
    worst = errors.reduce((a, b) => (a.routed - a.carry >= b.routed - b.carry ? a : b))
  const block = Math.max(1, Math.ceil(errors.length / 4)),
    sensitivity = []
  for (let i = 0; i < errors.length; i += block) {
    const subset = errors.filter((_, j) => j < i || j >= i + block)
    if (subset.length) sensitivity.push(average(subset.map((x) => x.routed - x.carry)))
  }
  return {
    rule: routeRule,
    pooled,
    groups,
    equalGroupDelta: average(groups.filter((x) => x.n).map((x) => x.specialist - x.carry)),
    worst,
    leaveBlockOut: sensitivity,
    errors,
    next: route(data.values.slice(-10)) ? 'specialist' : 'carry',
    adopt: false,
  }
}
export function origin(s) {
  const explicit = s.locator.match(/(?:^|\s)origin=([\w.-]{1,90})(?:\s|$)/i)?.[1]
  return seal(explicit || s.text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim())
}
function checkMeans(d, t, c) {
  const [header, ...lines] = d.sources[t.route.table].text.trim().split(/\r?\n/)
  assert(header.split(',')[3] === c.unit && !!c.unit.trim(), 'Register unit missing')
  const rows = lines.map((line, n) => {
    const [dataset, window, id, value] = line.split(',')
    assert(
      dataset === t.route.dataset &&
        window === c.covered[n].window &&
        Number(id) === c.covered[n].id &&
        Number(value) === c.covered[n].value,
      'Register row changed',
    )
    const excluded = c.policies
      .filter((p) => p.window === window && p.ids?.includes(+id))
      .map((p) => p.i)
    assert(equal(excluded, c.covered[n].basis), 'Exclusion scope changed')
    return { window, line: n + 2, value: +value, excluded }
  })
  const groups = c.current.groups.map((g) => {
    const all = rows.filter((x) => x.window === g.window),
      xs = all.filter((x) => !x.excluded.length)
    const sum = xs.reduce((a, x) => a + x.value, 0)
    assert(
      g.n === xs.length &&
        g.total === all.length &&
        g.mean === round(sum / xs.length) &&
        g.sum === round(sum),
      'Group or denominator mismatch',
    )
    return {
      name: g.window,
      n: g.n,
      total: g.total,
      sum: g.sum,
      unrounded: sum,
      mean: g.mean,
      rows: xs.map((x) => x.line),
      excluded: all.filter((x) => x.excluded.length),
    }
  })
  const [a, b] = groups
  assert(
    c.current.percent ===
      round((100 * (b.unrounded / b.n - a.unrounded / a.n)) / (a.unrounded / a.n)),
    'Relative change mismatch',
  )
  return groups
}
export function compileStudy(r) {
  const { plan, sources, steps } = r,
    forecast = plan.method === 'outlook'
  const snapshot = seal(sources),
    budget = allowance(r),
    end = steps.at(-1),
    done = end?.done && r.status === 'complete'
  const trace = !forecast && steps[1]?.artifact.trace
  const findings = [],
    conflicts = [],
    checks = [],
    claims = []
  const inputs = sources.map((s, i) => ({
    i,
    digest: s.sha256,
    family: origin(s),
    locator: s.locator,
    kind: s.kind,
    rights: 'local',
    edition: s.text.match(/\bEdition (\d+)\.$/)?.[1] || null,
  }))
  const hypotheses = designs[plan.method].map(([name, predict, test], i) => ({
    id: 'H' + (i + 1),
    name,
    predict,
    test,
  }))
  const objective = forecast
    ? 'Compare one-step absolute error and direction loss separately.'
    : 'Compare observed means under the applicable edition.'
  const contract = {
    version,
    objective,
    question: r.question,
    brief: plan.focus || '',
    baseline: forecast ? 'Last observation' : 'Every calendar row',
    hypotheses,
    holdout: forecast
      ? 'Ten prior observations only'
      : 'Full register, qualify each zero before acceptance',
    operators: forecast
      ? ['lag', 'route', 'forecast', 'reveal', 'absolute-error', 'brier', 'stratify']
      : ['resolve', 'match', 'exclude', 'group-mean', 'percent-change', 'restore'],
    rule: forecast ? routeRule : 'coverage/1',
  }
  if (forecast) {
    const history = parseSeries(sources).values.slice(0, 10)
    const state = {
      objective,
      snapshot,
      pending: hypotheses.map((h) => h.id),
      done: [],
      keys: [],
      left: budget.ms - budget.final,
      steps: 3,
      seed: 17,
    }
    // Lock the contrast before any later values are visible. Tied histories
    // can discriminate persistence but do not identify a trend.
    const trend = route(history)
    const contrasts = hypotheses.map(({ id }, i) => ({
      id,
      kind: 'compare',
      impact: [2, 2, 2][i],
      distinguish: [2, trend ? 3 : 1, 2][i],
      independence: i === 2 ? 1 : 2,
      cost: [30, 60, 45][i],
    }))
    contract.priority = selectAction(state, contrasts)
    contract.contrast = hypotheses.find((h) => h.id === contract.priority.selected)?.name
  }
  const program = seal(contract)
  const actions = steps.map((s, i) => ({
    id: r.id + '/' + i,
    parent: i ? r.id + '/' + (i - 1) : null,
    snapshot,
    program,
    permission: 'local-read',
    expected: s.artifact.prediction || hypotheses[Math.min(i, 2)].test,
    observed: s.observation,
    ms: s.usage?.wallMs || 0,
    ceiling: Math.min(10000, budget.ms),
    cancelled: false,
    output: seal(s.artifact),
  }))
  const used = actions.reduce((n, a) => n + a.ms, 0) + (r.model?.ms || 0)
  const sourceSet = inputs.map((x) => x.digest)
  const number = (metric, value, unit, groups, formula, source) =>
    claims.push({
      id: 'N' + (claims.length + 1),
      metric,
      value,
      unit,
      groups,
      formula,
      source,
      run: r.id,
      snapshot,
      program,
      verified: true,
    })
  let audit = null,
    objection = 'Independent evidence is still needed.',
    test = end?.next || hypotheses[0].test,
    decision = 'Checking the evidence',
    sensitivity = null,
    packet = null,
    resolved = false
  if (done && forecast) {
    const data = parseSeries(sources),
      a = end.artifact
    assert(
      steps[0].artifact.rule === routeRule &&
        steps[0].artifact.selected === route(data.values.slice(0, 10)),
      'The first prediction was not locked',
    )
    sensitivity = evaluateRoute(data, a.rows)
    const g = {
      n: a.rows.length,
      window: [a.rows[0].at, a.rows.at(-1).at],
      rows: [12, a.rows.length + 11],
      excluded: [],
      weights: a.checkpoint,
    }
    for (const [key, metric, formula] of [
      ['mae', 'Specialist MAE', 'error'],
      ['baseline', 'Last reading MAE', 'baseError'],
      ['brier', 'Specialist direction Brier', 'brier'],
      ['frequency', 'Frequency Brier', 'baseBrier'],
    ]) {
      assert(a[key] === average(a.rows.map((x) => x[formula])), 'Forecast metric differs')
      number(
        metric,
        a[key],
        formula.toLowerCase().includes('brier') ? 'probability²' : data.unit,
        g,
        'mean(' + formula + ')',
        0,
      )
    }
    number(
      'Routed MAE',
      sensitivity.pooled.routed,
      data.unit,
      g,
      'mean(abs(prior-only selection − actual))',
      0,
    )
    number(
      'Routed direction Brier',
      sensitivity.pooled.direction,
      'probability²',
      g,
      'mean((selected probability − observed increase)²)',
      0,
    )
    decision = 'Keep the simple baseline pending an independent series.'
    objection =
      'The largest routed error increase was ' +
      round(sensitivity.worst.routed - sensitivity.worst.carry) +
      ' at ' +
      sensitivity.worst.at +
      '. Adjacent windows overlap.'
    test = 'Lock the same rule on a separate series and compare both losses before adopting it.'
    conflicts.push({
      type: 'scope',
      detail: 'Absolute error and direction probability measure different outcomes.',
    })
    const best = contract.contrast
    findings.push('First comparison · ' + best)
    findings.push(
      'The rule selected the specialist on ' +
        sensitivity.groups[0].n +
        ' of ' +
        a.count +
        ' occasions.',
    )
    resolved = true
  } else if (done && trace) {
    const c = end.artifact.result
    audit = challengePool(r, trace, c, inputs)
    for (const x of audit.tests.slice(0, 3))
      if (c.current && x.percent !== c.current.percent)
        conflicts.push({ type: 'selection', detail: x.name + ' · ' + (x.percent ?? x.status) })
    const ctx = contextFor(r, trace.selected, c, true, trace)
    packet = ctx.packet
    if (ctx.blocked) conflicts.push({ type: 'missing spans', detail: ctx.blocked })
    if (r.model?.task === 'reading' || r.model?.attempts) {
      const m = r.model
      assert(
        Array.isArray(m.attempts) &&
          m.attempts.length <= budget.calls &&
          m.task === 'reading' &&
          (m.verdict === 'accepted') === !!m.attempts.at(-1)?.valid,
        'Reading disposition mismatch',
      )
      assert(
        equal(m.ids, ctx.ids) && m.packet && ['direct', 'coverage'].includes(m.strategy),
        'Missing evidence packet',
      )
      let instruction =
        ctx.instruction + (m.strategy === 'coverage' ? coverageReview(trace, ctx.ids) : '')
      if (m.support && !m.support.unavailable)
        instruction +=
          '\nA fallible measurement helper suggests ' +
          { A: 'first mean higher', B: 'second mean higher', C: 'equal means' }[m.support.helper] +
          '. Recheck the original evidence yourself.'
      for (const [i, a] of m.attempts.entries()) {
        const prompt =
          instruction +
          (i
            ? '\nUse only indices ' +
              ctx.ids.join(', ') +
              '. Check the means again. The comparison alone cannot prove a cause.'
            : '')
        assert(
          a.usage?.digest === createHash('sha256').update(prompt).digest('hex') &&
            a.usage.task === 'reading' &&
            a.usage.limit === budget.completion,
          'Invocation does not match this evidence',
        )
      }
      if (m.manifest) assert(equal(m.manifest, ctx.manifest), 'Decision context changed')
      assert(equal(r.model.packet, packet), 'Source spans changed')
      const required = packet.coverage.filter((x) => x.required)
      for (const a of r.model.attempts.filter((x) => x.valid)) {
        const expected = !c.current
          ? 'unknown'
          : c.current.percent === 0
            ? 'same'
            : c.current.percent > 0
              ? 'rise'
              : 'fall'
        assert(
          !ctx.blocked &&
            a.answer.direction === expected &&
            a.answer.cause === 'unknown' &&
            a.answer.refs.every((i) => ctx.ids.includes(i)) &&
            (!trace.route || required.every((x) => x.present && a.answer.refs.includes(x.source))),
          'Unsupported model reading',
        )
      }
    }
    if (c.current) {
      const groups = checkMeans(r, trace, c)
      number(
        'Observed change',
        c.current.percent,
        '%',
        groups,
        '100 × (second mean − first mean) / first mean',
        trace.route.table,
      )
      for (const g of groups)
        number(
          g.name + ' mean',
          g.mean,
          c.unit,
          [g],
          'included sum / observed count',
          trace.route.table,
        )
      decision = c.title
      resolved = true
      objection = c.missed.length
        ? 'Counting excluded rows would give ' +
          c.calendar.percent +
          '% instead. This cannot establish causation.'
        : c.cause
      if (c.missed.length) conflicts.push({ type: 'denominator', detail: objection })
      const reverse = [...groups].reverse()
      sensitivity = {
        restored: c.calendar.percent,
        corrected: c.current.percent,
        oppositeOrder: reverse[0].mean
          ? round(100 * (reverse[1].mean / reverse[0].mean - 1))
          : null,
      }
      findings.push(...groups.map((g) => g.name + ' used ' + g.n + ' of ' + g.total + ' readings.'))
    } else {
      decision = c.reason
      objection = c.reason
      conflicts.push({ type: c.status, detail: c.reason })
    }
    checks.push(...packet.coverage)
  }
  const families = new Map()
  for (const x of inputs) {
    if (families.has(x.family))
      conflicts.push({
        type: 'duplicate',
        detail:
          'Sources ' + (families.get(x.family) + 1) + ' and ' + (x.i + 1) + ' share an origin.',
      })
    else families.set(x.family, x.i)
  }
  const stop = !done
    ? ['stopped', 'failed', 'paused'].includes(r.status)
      ? r.reason || r.status
      : 'running'
    : plan.mode !== 'once'
      ? 'monitoring'
      : resolved
        ? 'resolved'
        : 'uncertainty'
  return JSON.parse(
    JSON.stringify({
      version,
      snapshot,
      contract,
      program,
      inputs,
      audit,
      actions,
      checks,
      packet,
      claims,
      conflicts,
      decision,
      objection,
      test,
      findings,
      sensitivity,
      stop,
      budget: {
        ...budget,
        used,
        observedCalls:
          r.model?.calls?.length ?? r.model?.attempts?.length ?? (r.model?.usage ? 1 : 0),
        tokens: [
          ...(r.model?.attempts || []).map((a) => a.usage),
          r.model?.usage,
          ...(r.model?.calls || []),
        ]
          .flatMap((x) => x?.metrics || [])
          .map((x) => ({ input: x.inputTokens, output: x.outputTokens, cache: x.cachedTokens })),
        observedSearches: trace?.log?.length || 0,
        peakKiB: Math.max(0, ...steps.map((x) => x.usage?.peakKiB || 0)),
        dynamicMs: reserve(
          budget.ms,
          true,
          Math.max(1, steps.length),
          Math.ceil(Math.max(0, ...steps.map((x) => x.usage?.wallMs || 0))),
        ),
        remaining: Math.max(0, budget.ms - used),
      },
      lineage: r.series || null,
      learning:
        r.imported ||
        r.lineage ||
        r.parent ||
        r.sources.some((s) => /correction|fixture|sealed|synthetic/i.test(s.kind))
          ? 'excluded'
          : 'subject to local permission',
      wake: forecast
        ? 'A replacement for the same series and dates'
        : 'An applicable coverage amendment',
      sourceSet,
    }),
  )
}

// Replay a bounded view over the already acquired result sets. No extra
// queries, downloads or speculative rollouts are charged as observations.
function challengePool(r, t, c, inputs) {
  const counts = new Map()
  for (const x of inputs) counts.set(x.family, (counts.get(x.family) || 0) + 1)
  const dominant = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
  const pool = inputs.map((x) => ({
    i: x.i,
    family: x.family,
    reason: t.selected.includes(x.i)
      ? 'inspected'
      : t.found.includes(x.i)
        ? 'no matching scope or secondary account'
        : 'outside the retrieved chain',
  }))
  const tests = []
  function inspect(name, indices) {
    const view = indices.map((i) => r.sources[i])
    const replay = {
      find: (q) => {
        const hits = t.log.find((x) => x.q === q)?.result || []
        return indices.map((i, j) => (hits.includes(i) ? j : -1)).filter((j) => j >= 0)
      },
    }
    const candidate = discover(r.question, view, { learn: r.plan.links !== 'direct' }, replay)
    const result = calculate(view, candidate)
    tests.push({ name, indices, status: result.status, percent: result.current?.percent ?? null })
  }
  const indices = inputs.map((x) => x.i)
  inspect('Reverse the search order', [...indices].reverse())
  inspect(
    'Remove the largest source family',
    indices.filter((i) => inputs[i].family !== dominant),
  )
  inspect(
    'Prioritize amendments',
    indices.slice().sort((a, b) => Number(inputs[b].edition || 0) - Number(inputs[a].edition || 0)),
  )
  tests.push({
    name: 'Count all recorded days',
    status: c.status,
    percent: c.calendar?.percent ?? null,
  })
  return {
    pool,
    tests,
    stop: 'All retrieved originals checked within this snapshot',
    inspection: t.inspection,
  }
}
