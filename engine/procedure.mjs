// The compiler is the only writer of executable expressions. Never execute an
// imported tree. Recompile from the reviewed directive at every trust boundary.
import { judge, evaluate, jackknife } from './judge.mjs'
import { createHash } from 'node:crypto'
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const sum = (xs) => xs.reduce((a, b) => a + b, 0)
const fmt = (x) => String(+x.toFixed(6))
const num = (x) => {
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(x) || Math.abs(+x) > 1e7)
    throw Error(
      'Supply finite numeric measurements within ±10,000,000. Check units and missing entries.',
    )
  return +x
}
const ops = {
  '+': (x, y) => x + y,
  '-': (x, y) => x - y,
  '*': (x, y) => x * y,
  '/': (x, y) => (y === 0 ? NaN : x / y),
  min: Math.min,
  max: Math.max,
  ne: (x, y) => x !== y,
  eq: (x, y) => x === y,
  gt: (x, y) => x > y,
  ge: (x, y) => x >= y,
  and: (x, y) => x && y,
  or: (x, y) => x || y,
  if: (x, y, z) => (x ? y : z),
}
function calc(t, env) {
  if (!Array.isArray(t)) return env[t]
  const [op, ...args] = t
  if (!Object.hasOwn(ops, op)) throw Error('Unrecognized operation')
  return ops[op](...args.map((x) => calc(x, env)))
}
function rows(p, sources) {
  if (p.issue) throw Error(p.issue)
  const data = sources[p.source].text
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.split(',').map((t) => t.trim()))
  const seen = new Set()
  for (const [i, r] of data.entries()) {
    if (
      r.length !== p.headers.length ||
      r.some(
        (x) =>
          !x || x.includes('"') || x.length > 80 || /^(?:n\/?a|null|nan|missing|[?])$/i.test(x),
      )
    )
      throw Error(
        'Check row ' + (i + 2) + '. Supply one unquoted value per column. No rows were dropped.',
      )
    if (seen.has(r[p.id]))
      throw Error(
        'Repeated row key at line ' +
          (i + 2) +
          '. Identify an independent unit or separate repeated measurements.',
      )
    seen.add(r[p.id])
  }
  return data
}
const factor = (n) => (n <= 1 ? 1 : n * factor(n - 1))
// Enumerate predicates over typed examples. Preserve the first failing
// example, so each repair can be reviewed without a model transcript.
function learn(choices, examples, history) {
  for (const expr of choices) {
    const counter = examples.find(([env, target]) => calc(expr, env) !== target)
    history.push({ expr, counter: counter || null })
    if (!counter) return expr
  }
  throw Error('No expression satisfies the examples.')
}
const node = (op, why, from, schema, limit, pass, fail) => ({
  op,
  why,
  from,
  schema,
  limit,
  pass,
  fail,
})
function compile(p, data) {
  let limit = 0,
    code,
    versions = [],
    level = 'composition',
    nodes = []
  const n = data.length
  if (p.goal === 'optimize') {
    if (n > 7 || n < 2)
      throw Error(
        'Exact order search supports 2–7 rows. Split only if decisions are independent. No optimum claimed.',
      )
    limit = factor(n) * p.costs.length
    if (limit > 52000)
      throw Error(
        'More than 52,000 candidate orders. Narrow the range or partition independent inputs.',
      )
    if (
      data.some((r) =>
        [p.duration, p.due].some((k, i) => {
          const t = num(r[k]) * p.scale[i] * 60
          return t < 0 || !Number.isSafeInteger(t)
        }),
      ) ||
      p.costs.some((x) => !Number.isSafeInteger(x * 60))
    )
      throw Error('Use nonnegative whole seconds with one origin for every time.')
    const changes = [
      ['ne', 'previous', 'category'],
      ['eq', 'previous', 'category'],
    ]
    const flags = [
      'started',
      ...changes,
      ...changes.flatMap((x) => [
        ['or', 'started', x],
        ['and', 'started', x],
      ]),
    ]
    const guard = learn(
      flags,
      [
        [{ started: false, previous: null, category: 'a' }, false],
        [{ started: true, previous: 'a', category: 'a' }, false],
        [{ started: true, previous: 'a', category: 'b' }, true],
      ],
      versions,
    )
    const penalty = ['if', guard, 'cost', 'zero']
    const advance = learn(
      [
        'length',
        ['+', 'clock', 'length'],
        ['+', 'length', penalty],
        ['+', ['+', 'clock', 'length'], penalty],
      ],
      [
        [
          { clock: 0, length: 1, started: false, previous: null, category: 'a', cost: 2, zero: 0 },
          1,
        ],
        [{ clock: 1, length: 1, started: true, previous: 'a', category: 'a', cost: 2, zero: 0 }, 2],
        [{ clock: 2, length: 1, started: true, previous: 'a', category: 'b', cost: 2, zero: 0 }, 5],
      ],
      versions,
    )
    const fails = learn(
      ['gt', 'ge'].map((op) => [op, 'clock', 'bound']),
      [
        [-1, false],
        [0, p.strict],
        [1, true],
      ].map(([x, expected]) => [{ clock: x + 1, bound: 1 }, expected]),
      versions,
    )
    code = {
      bind: { key: p.id, category: p.group, length: p.duration, bound: p.due },
      units: 'seconds',
      initial: { clock: 0, previous: null, started: false, zero: 0 },
      advance,
      fails,
      score: [p.primary, p.primary === 'late' ? 'elapsed' : 'late'],
      domain: p.costs.map((x) => x * 60),
      invariants: [
        'unique permutation',
        'one row per transition',
        'first transition free',
        'no overlap',
      ],
    }
    nodes = [
      node('fold', 'Test the listed baseline', ['rows', 'code'], 'timeline', n, 'permute', 'stop'),
      node(
        'permute',
        'Compare contiguous and unrestricted orders',
        ['rows', 'fold'],
        'ranked timelines',
        limit,
        'check',
        'stop',
      ),
      node(
        'check',
        'Check each optimum independently',
        ['permute'],
        'subset minima',
        2 ** n * p.costs.length,
        'boundary',
        'reject',
      ),
      node(
        'boundary',
        'Look for a changed decision',
        ['check'],
        'adjacent regimes',
        p.costs.length,
        'stop',
        'stop',
      ),
    ]
  } else if (p.goal === 'induce') {
    level = 'procedure'
    limit = 6000
    const rejected = []
    // Only the development prefix is passed to the enumerator.
    code = fit(p, data.slice(0, p.cut), rejected)
    versions = rejected
    nodes = [
      node(
        'enumerate',
        'Find the shortest exact calculation',
        ['development'],
        'expression',
        limit,
        'confirm',
        'collect',
      ),
      node(
        'confirm',
        'Test without further tuning',
        ['enumerate', 'reserved'],
        'independent scores',
        n - p.cut,
        'stop',
        'collect',
      ),
    ]
  } else {
    limit = n * n
    code = {
      delta: ['-', p.right, p.left],
      aggregate: 'mean',
      resample: 'omit one key',
      invariants: ['one complete pair per key', 'common scale'],
    }
    nodes = [
      node('map', 'Compare like units', ['rows'], 'paired changes', n, 'omit', 'stop'),
      node(
        'omit',
        'Test dependence on one unit',
        ['map'],
        'interval',
        limit,
        'sign check',
        'median',
      ),
      node('median', 'Locate a reversal', ['omit'], 'influential keys', n, 'collect', 'stop'),
      node('sign check', 'Count agreement', ['omit'], 'sign counts', n, 'stop', 'collect'),
    ]
  }
  const schemas = new Map(
    Object.entries({
      rows: 'keyed records',
      code: 'typed expression',
      development: 'training rows',
      reserved: 'confirmation rows',
    }),
  )
  const seen = new Set(schemas.keys())
  for (const step of nodes) {
    if (!step.from.every((x) => seen.has(x)) || !Number.isSafeInteger(step.limit) || step.limit < 1)
      throw Error('Invalid dependency or work limit')
    step.inputs = step.from.map((name) => ({ name, type: schemas.get(name) }))
    step.evidence = {
      source: p.source,
      columns: p.headers,
      first: step.op === 'confirm' ? p.cut + 2 : 2,
      last: step.op === 'enumerate' ? p.cut + 1 : data.length + 1,
    }
    step.invariants = code.invariants
    step.failure = 'Stop on a schema, range or invariant violation.'
    schemas.set(step.op, step.schema)
    seen.add(step.op)
  }
  for (const step of nodes)
    for (const dest of [step.pass, step.fail])
      if (!seen.has(dest) && !['stop', 'reject', 'collect'].includes(dest))
        throw Error('Unknown branch')
  return {
    version: 'procedure/1',
    level,
    code,
    versions,
    nodes,
    limit,
    split: p.cut || null,
    stop: 'One bounded search and one independent check. Never refit on confirmation.',
    source: p.source,
  }
}
function pretty(t, h) {
  if (typeof t === 'number') return h[t]
  const [op, l, r] = t,
    a = pretty(l, h),
    b = pretty(r, h)
  return op.length === 1 ? '(' + a + ' ' + op + ' ' + b + ')' : op + '(' + a + ', ' + b + ')'
}
function fit(p, training, rejected) {
  const dim = p.headers.map((s) => s.match(/\(([^)]+)\)/)?.[1] || '')
  const target = dim[p.target]
  const rows = training.map((row) => row.map((x, i) => (i === p.id ? x : num(x))))
  if (rows.some((row) => !Number.isFinite(row[p.target])))
    throw Error('Supply an observed result for each development example.')
  const pool = p.features.map((k) => ({ tree: k, unit: dim[k] }))
  if (
    p.features.some((k) =>
      /later|outcome|post.event|afterwards|future|actual result/i.test(p.headers[k]),
    )
  )
    throw Error('Exclude measurements unavailable at decision time.')
  let tested = 0
  const check = ({ tree, unit }) => {
    if (unit !== target) return false
    tested++
    const i = rows.findIndex((row) => !Object.is(calc(tree, row), row[p.target]))
    if (i !== -1 && rejected.length < 8)
      rejected.push({ tree, failedRow: i + 2, expected: rows[i][p.target] })
    return i === -1
  }
  const combine = (a, b) => {
    const list = []
    for (const op of ['+', '-', 'min', 'max', '*', '/']) {
      let unit
      if (op === '*') unit = !a.unit ? b.unit : !b.unit ? a.unit : a.unit + '*' + b.unit
      else if (op === '/') unit = a.unit === b.unit ? '' : !b.unit ? a.unit : a.unit + '/' + b.unit
      else if (a.unit === b.unit) unit = a.unit
      else continue
      list.push({ tree: [op, a.tree, b.tree], unit })
    }
    return list
  }
  const pairs = pool.flatMap((a) => pool.flatMap((b) => combine(a, b)))
  const found = []
  for (const batch of [
    pool,
    pairs,
    pairs.flatMap((a) => pool.flatMap((b) => [...combine(a, b), ...combine(b, a)])),
  ]) {
    for (const x of batch) if (check(x)) found.push(x)
    if (found.length) break
  }
  if (!found.length)
    throw Error(
      'No exact unit-compatible rule with up to two binary operations. Collect an additional input or inspect a residual. Reserved rows remain unused.',
    )
  return {
    expression: found[0].tree,
    unit: target,
    rule: pretty(found[0].tree, p.headers),
    tested,
    ties: found.length,
    objective: 'zero error on every reserved example',
    invariants: ['matching dimensions', 'no future columns', 'no refit'],
  }
}
function orderData(p, data) {
  return data.map((r) => ({
    key: r[p.id],
    group: r[p.group],
    duration: Math.round(num(r[p.duration]) * p.scale[0] * 60),
    due: Math.round(num(r[p.due]) * p.scale[1] * 60),
  }))
}
function fold(rows, cost, c) {
  const state = { ...c.initial, cost }
  const timeline = []
  let late = 0
  for (const row of rows) {
    Object.assign(state, { category: row.group, length: row.duration, bound: row.due })
    state.clock = calc(c.advance, state)
    const missed = calc(c.fails, state)
    late += +missed
    timeline.push({ key: row.key, finish: state.clock, due: row.due, late: missed })
    state.previous = row.group
    state.started = true
  }
  return { timeline, elapsed: state.clock, late }
}
function solve(p, data, code) {
  const rows = orderData(p, data)
  const [a, b] = code.score
  const compare = (x, y) => x[a] - y[a] || x[b] - y[b]
  return code.domain.map((cost) => {
    const current = fold(rows, cost, code)
    let grouped, all
    const path = []
    function visit(mask, blocks) {
      if (path.length === rows.length) {
        const x = fold(path, cost, code)
        if (!all || compare(x, all) < 0) all = x
        if (
          blocks === new Set(rows.map((r) => r.group)).size &&
          (!grouped || compare(x, grouped) < 0)
        )
          grouped = x
        return
      }
      for (let i = 0; i < rows.length; i++)
        if (!(mask & (1 << i))) {
          const changed = path.at(-1)?.group !== rows[i].group
          path.push(rows[i])
          visit(mask | (1 << i), blocks + Number(changed))
          path.pop()
        }
    }
    visit(0, 0)
    const options = [current, grouped, all]
    judge(rows, cost, p, options)
    return {
      cost: cost / 60,
      grouped: compare(grouped, all) === 0,
      options: options.map((x) => ({
        ...x,
        elapsed: x.elapsed / 60,
        timeline: x.timeline.map((t) => ({ ...t, finish: t.finish / 60, due: t.due / 60 })),
      })),
    }
  })
}
const order = (o) => o.timeline.map((t) => t.key).join(' → ')
const stat = (o) => o.late + ' late · ' + fmt(o.elapsed) + ' min'
const show = (o) =>
  o.timeline
    .map((x) => x.key + ' ' + fmt(x.finish) + '/' + fmt(x.due) + (x.late ? ' late' : ''))
    .join(', ')
function reportOrder(p, results) {
  const { options, grouped } = results[0]
  const changes = results.filter((x, i) => !i || x.grouped !== results[i - 1].grouped)
  const ranges = changes.map((x, i) => {
    const j = results.indexOf(changes[i + 1])
    const last = results[j === -1 ? results.length - 1 : j - 1].cost
    return (
      fmt(x.cost) +
      (x.cost === last ? '' : '–' + fmt(last)) +
      ' min · ' +
      (x.grouped ? 'group' : 'interleave')
    )
  })
  const sensitivity = results.length > 1
  const choice = options[grouped ? 1 : 2]
  const action = sensitivity ? ranges.join(' / ') : order(choice)
  const details = changes
    .map((x) => {
      const [, g, b] = x.options
      const gain = g.late - b.late
      const reason =
        gain > 0
          ? 'Interleaving recovers ' + gain + ' cutoff' + (gain === 1 ? '' : 's') + '.'
          : x.grouped
            ? b.late
              ? 'Even the best order misses ' + b.late + '. Grouping now ties it on time.'
              : 'Grouping meets all cutoffs and ties the earliest finish.'
            : 'The finish time breaks the tie.'
      return (
        fmt(x.cost) +
        ' min. ' +
        reason +
        ' Grouped finishes / cutoffs · ' +
        show(g) +
        '. Best unrestricted · ' +
        show(b) +
        '.'
      )
    })
    .join(' ')
  return {
    type: 'order comparison',
    options,
    results,
    action,
    details,
    title: sensitivity
      ? changes.length > 1
        ? 'The best strategy changes with the transition cost.'
        : 'One strategy works across the tested range.'
      : grouped
        ? 'Grouping ties the best feasible order.'
        : 'Interleaving wins under your priorities.',
    lead: sensitivity
      ? 'Checked all orders at each of ' +
        results.length +
        ' change times. Open a time below to inspect every finish against its cutoff.'
      : 'Listed · ' +
        stat(options[0]) +
        '. Grouped · ' +
        stat(options[1]) +
        '. Best · ' +
        stat(options[2]) +
        '.',
    comparison: sensitivity
      ? ranges.map((label, i) => [label, changes[i].options[2].late + ' late at start'])
      : ['Listed', 'Best grouped', 'Best unrestricted'].map((k, i) => [k, stat(options[i])]),
    limitation:
      'Exact only for these rows, fixed change times and one uninterrupted resource. All rows must be ready at the start.',
    check: 'All permutations checked against independent subset minima. Times in minutes.',
  }
}
function resultFor(p, data, plan, prev) {
  const { code } = plan
  if (p.goal === 'optimize') return reportOrder(p, solve(p, data, code))
  if (p.goal === 'induce') {
    const predictions = data.map((row, i) => {
      const r = row.map((x, j) => (j === p.id ? x : num(x)))
      const prediction = calc(code.expression, r)
      const check = evaluate(code.expression, r)
      if (!Object.is(prediction, check)) throw Error('Arithmetic check failed')
      return {
        line: i + 2,
        key: row[p.id],
        actual: r[p.target],
        prediction: Number.isFinite(prediction) ? prediction : null,
        stage: i < p.cut ? 'development' : 'confirmation',
        pass: prediction === r[p.target],
      }
    })
    const fail = predictions.find((x) => !x.pass)
    return {
      type: 'derived rule',
      predictions,
      action: fail
        ? 'Record the missing condition for ' + fail.key + ' and collect fresh confirmation rows.'
        : 'Check ' + code.rule + ' on an independent sample before use.',
      title: fail
        ? 'The fitted rule failed a new example.'
        : 'A compact rule survived the reserved examples.',
      lead:
        p.headers[p.target] +
        ' = ' +
        code.rule +
        '. ' +
        code.tested +
        ' expressions tested. ' +
        code.ties +
        ' shortest matches before confirmation.',
      comparison: [
        ['Development rows', String(p.cut)],
        [
          'Reserved matches',
          predictions.slice(p.cut).filter((x) => x.pass).length + ' / ' + (data.length - p.cut),
        ],
      ],
      details: fail
        ? 'Line ' +
          fail.line +
          ' gave ' +
          fail.actual +
          ' against ' +
          (fail.prediction ?? 'an undefined prediction') +
          '. Do not apply this rule.'
        : 'Every row agrees. Other formulas can fit the same observations.',
      check: 'Independent stack calculation on each row. Exact numerical agreement required.',
      limitation:
        'The split follows supplied row order. Independence, provenance and generality remain unproved.',
    }
  }
  const pairs = data.map((r) => [num(r[1]), num(r[2])])
  const changes = data.map((r) => calc(code.delta, [r[0], num(r[1]), num(r[2])]))
  const total = sum(changes)
  const mean = total / data.length
  const omit = changes.map((x) => (total - x) / (data.length - 1))
  jackknife(pairs, omit)
  const unstable = omit.some((x) => Math.sign(x) !== Math.sign(mean)) || mean === 0
  const sorted = changes.toSorted((a, b) => a - b)
  if (prev.branch !== (unstable ? 'median' : 'sign check'))
    throw Error('Unexpected sensitivity branch')
  const secondary =
    prev.branch === 'median'
      ? (sorted[Math.floor((data.length - 1) / 2)] + sorted[Math.floor(data.length / 2)]) / 2
      : changes.filter((x) => x > 0).length
  const weak = data.filter((r, i) => Math.sign(omit[i]) !== Math.sign(mean)).map((r) => r[0])
  return {
    type: 'paired comparison',
    mean,
    omit,
    secondary,
    branch: unstable ? 'median' : 'sign check',
    weak,
    title:
      mean === 0
        ? 'The paired changes average to zero.'
        : unstable
          ? 'One pair can change the interpretation.'
          : 'The direction survives every single omission.',
    lead:
      'Mean paired change · ' +
      fmt(mean) +
      ' ' +
      p.unit +
      '. Omitting one pair at a time gives ' +
      fmt(Math.min(...omit)) +
      ' to ' +
      fmt(Math.max(...omit)) +
      ' ' +
      p.unit +
      '.',
    comparison: [
      ['Independent pairs assumed', String(data.length)],
      ['Mean change', fmt(mean)],
      [unstable ? 'Median change' : 'Positive pairs', fmt(secondary)],
    ],
    details: weak.length
      ? 'Check the original rows for ' + weak.join(', ') + '. No pair was discarded.'
      : 'The measurement order and sampling process could still matter.',
    action: p.causal
      ? 'Repeat under randomized assignment with an independent control.'
      : unstable
        ? 'Remeasure influential pairs and repeat the comparison on new units.'
        : 'Repeat on a new group before extending the result.',
    limitation:
      'Descriptive sensitivity only. Pairing does not identify a cause. The omission range is not a confidence interval.',
    check: 'Recomputed each omission from separate column sums.',
  }
}
function stop(event, issue, artifact = {}) {
  return event(
    'A required measurement or condition is missing.',
    issue,
    {
      ...artifact,
      result: {
        type: 'collection protocol',
        title: 'The question is still open.',
        lead: issue,
        action: issue,
        comparison: [],
        details: 'No proxy was scored.',
        limitation: 'A checked solution is unavailable under these inputs.',
        check: 'The procedure stopped before making a recommendation.',
      },
    },
    true,
  )
}
export function procedure(r, event) {
  const p = r.problem.proposal
  const i = r.steps.length
  if (!i) {
    try {
      const data = rows(p, r.sources)
      const compiled = compile(p, data)
      const frozen = hash([compiled, p, r.sources.map((s) => s.sha256)])
      return event(p.outcome, compiled.nodes[0].why, {
        compiled,
        frozen,
        inputs: r.sources.map((s) => s.sha256),
      })
    } catch (e) {
      return stop(event, e.message)
    }
  }
  const { compiled } = r.steps[0].artifact
  const data = rows(p, r.sources)
  if (i === 1) {
    if (p.goal === 'optimize') {
      const listed = fold(orderData(p, data), compiled.code.domain[0], compiled.code)
      return event(
        'Listed order · ' + listed.late + ' late in ' + fmt(listed.elapsed / 60) + ' minutes.',
        listed.late
          ? 'Search for an order with fewer misses and challenge strict groups.'
          : 'Check whether another order can shorten completion while respecting the priorities.',
        { listed },
      )
    }
    if (p.goal === 'induce')
      return event(
        'Frozen candidate · ' + compiled.code.rule,
        'Open the reserved rows once. Reject on a single failure.',
        { rule: compiled.code.rule, cut: p.cut },
      )
    const changes = data.map((r) => num(r[2]) - num(r[1]))
    const total = sum(changes)
    const unstable = changes.some((x) => Math.sign(total - x) !== Math.sign(total)) || !total
    return event(
      'Paired mean · ' +
        fmt(total / changes.length) +
        '. ' +
        (unstable ? 'The direction is fragile.' : 'Every omission keeps the direction.'),
      unstable
        ? 'Find influential keys and compute a median.'
        : 'Count individual pairs that agree.',
      { branch: unstable ? 'median' : 'sign check' },
    )
  }
  const result = resultFor(p, data, compiled, r.steps[1].artifact)
  return event(result.title, result.action, { result }, true)
}

// Compile only reviewed operators. The tree is rebuilt before opening each
// prediction window. No plan or imported artifact supplies executable code.
export function discriminate(history) {
  if (history.length < 4 || !history.slice(-4).every(Number.isFinite)) return false
  const rising = ['and', ['gt', 'd', 'c'], ['and', ['gt', 'c', 'b'], ['gt', 'b', 'a']]]
  const falling = ['and', ['gt', 'a', 'b'], ['and', ['gt', 'b', 'c'], ['gt', 'c', 'd']]]
  const [a, b, c, d] = history.slice(-4)
  return calc(['or', rising, falling], { a, b, c, d })
}
