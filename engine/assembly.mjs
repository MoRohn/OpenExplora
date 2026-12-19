// Only explicit scope metadata permits cross-run measurement joins. No fuzzy identity.
import { stratify } from './field.mjs'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual as equal } from 'node:util'
const sha = (text) => createHash('sha256').update(text).digest('hex')
export const digest = (x) => sha(JSON.stringify(x))
const check = (ok, msg = 'Assembly differs from its source revisions.') => {
  if (!ok) throw Error(msg)
}
const clean = (x) =>
  typeof x === 'string' &&
  x.trim() === x &&
  x.length > 0 &&
  x.length <= 100 &&
  !/[\r\n,|"\x00]/.test(x)
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
export function describe(s) {
  if (!s?.locator?.startsWith('OE1|')) return null
  const parts = s.locator.split('|')
  const [, role, batch, site, period, namespace, unit, version] = parts
  check(
    parts.length === 8 &&
      parts.every(clean) &&
      ['measure', 'condition', 'patch'].includes(role) &&
      /^[1-9]\d{0,6}$/.test(version),
    'Check the collection, time range, key namespace, unit and edition.',
  )
  const [head, ...lines] = s.text.trim().split(/\r?\n/)
  const header = head.split(',')
  check(
    header.length === (role === 'measure' ? 3 : 2) &&
      header.every(clean) &&
      new Set(header).size === header.length &&
      lines.length &&
      lines.length <= 500,
    'Expected a header and 1–500 rows with unique column names.',
  )
  const scope = [batch, site, period, namespace, unit, header[0]]
  check(
    role === 'condition' || header.at(-1) === unit,
    'Measurement heading and declared unit must match exactly.',
  )
  const rows = lines.map((line, i) => {
    const values = line.split(',')
    check(
      values.length === header.length && values.every(clean),
      'Missing cell, ambiguous quoting or extra column.',
    )
    if (role !== 'condition')
      check(
        /^[-+]?\d+(\.\d+)?$/.test(values.at(-1)) && Math.abs(+values.at(-1)) < 1e8,
        'Use finite decimal measurements.',
      )
    return { key: values[0], values, row: i + 2 }
  })
  check(
    new Set(rows.map((x) => x.key)).size === rows.length,
    'Duplicate row identity. Each key must occur once.',
  )
  const channel = digest(scope)
  return {
    role,
    channel,
    scope,
    version: +version,
    rows,
    header,
    family: digest([scope, role === 'condition' ? 'condition' : 'measure']),
  }
}
export function reference(run, position) {
  const s = run.sources[position]
  return {
    run: run.id,
    position,
    source: s,
    learned: run.created,
    record: digest(run),
    access: 'local',
    rights: 'Review required before sharing',
  }
}
export function build(inputs, methods = []) {
  check(Array.isArray(inputs) && inputs.length > 0 && inputs.length <= 10 && methods.length <= 2)
  const parsed = inputs.map((x) => describe(x.source))
  const base = parsed[0]
  check(
    base?.role === 'measure' && parsed.every((p) => p?.channel === base.channel),
    'The batch, facility, period, namespace, key or unit differs.',
  )
  const [key, group, unit] = base.header
  const labels = [...new Set(base.rows.map((row) => row.values[1]))].sort(order)
  check(labels.length === 2, 'A comparable result needs exactly two groups.')
  const matrix = new Map(
    base.rows.map((x) => [x.key, { key: x.key, fields: [...x.values], measure: [0, x.row] }]),
  )
  let edition = base.version,
    condition = null
  for (let j = 1; j < parsed.length; j++) {
    const p = parsed[j]
    if (p.role === 'patch') {
      check(!condition && p.version === edition + 1, 'Wait for the preceding measurement edition.')
      edition = p.version
      for (const row of p.rows) {
        const m = matrix.get(row.key)
        check(m, 'A correction names an unknown key.')
        m.fields[2] = row.values[1]
        m.measure = [j, row.row]
      }
    } else {
      check(
        p.role === 'condition' && !condition && p.rows.length === matrix.size,
        'Condition coverage must match the measurements exactly.',
      )
      condition = p
      for (const row of p.rows) {
        const m = matrix.get(row.key)
        check(m, 'Unmatched key. No partial join was used.')
        m.fields.push(row.values[1])
        m.condition = [j, row.row]
      }
    }
  }
  if (condition) {
    const strata = new Map()
    for (const m of matrix.values()) {
      const c = m.fields[3]
      if (!strata.has(c)) strata.set(c, new Set())
      strata.get(c).add(m.fields[1])
    }
    check(
      strata.size >= 2 && strata.size <= 10 && [...strata.values()].every((x) => x.size === 2),
      'Each condition needs both groups. Supply 2–10 shared conditions.',
    )
  }
  const rows = [...matrix.values()].sort(
    (x, y) => order(x.fields[1], y.fields[1]) || order(x.key, y.key),
  )
  const text = [
    [key, group, unit, ...(condition ? [condition.header[1]] : [])],
    ...rows.map((m) => m.fields),
  ]
    .map((r) => r.join(','))
    .join('\n')
  check(text.length <= 30000, 'Assembled table exceeds 30,000 characters.')
  const source = {
    text,
    kind: 'Derived table',
    label: condition ? 'Matched records' : 'Measured records',
    locator: base.scope.slice(0, 3).join(' · ').slice(0, 280),
    sha256: sha(text),
  }
  const sums = labels.map((g) => {
    const subset = rows.filter((x) => x.fields[1] === g)
    return subset.reduce((a, x) => a + Number(x.fields[2]), 0) / subset.length
  })
  const delta = sums[0] - sums[1]
  const prediction = {
    claim: delta
      ? 'If group composition hides a reversal, the gap will have the opposite sign in every comparable category.'
      : 'A pooled tie may hide a nonzero gap in a comparable category.',
    rival: 'The pooled direction persists or the categories disagree.',
    sign: Math.sign(delta),
    rule: 'Require complete one-to-one coverage and both groups per category. Compare unrounded means once per distinct input revision.',
    scope: base.channel,
    source: inputs[0].source.sha256,
  }
  const recipe = {
    version: 'assembly/1',
    inputs,
    methods,
    scope: base.scope,
    channel: base.channel,
    edition,
    conditionEdition: condition?.version ?? null,
    labels,
    unit,
    delta,
    prediction,
    alternatives: [
      'Compare inside every observed category',
      'Retain the pooled estimate and wait if coverage is incomplete',
    ],
    assumption:
      'Each key names one observation with the same meaning across the supplied collection. Matching cannot remove unmeasured differences.',
    analogies: methods.map((m) => ({
      run: m.run,
      roles: ['identity', 'group', 'measurement', 'condition'].map((role, i) => ({
        role,
        from: m.source.text.split(/\r?\n/)[0].split(',')[i],
        to: [key, group, unit, condition?.header[1] || null][i],
      })),
      invalidIf: 'Missing groups or incomparable conditions',
    })),
    transform:
      'Exact key join. Replace only named cells in increasing edition order. No conversions or dropped rows.',
    rows: rows.map(({ key, measure, condition }) => ({
      key,
      measure,
      ...(condition ? { condition } : {}),
    })),
  }
  return { source, recipe }
}
// Carry one prior input set, never a recursive chain of runs. This lets the
// portable checker derive the change statement without trusting a text summary.
export function explainRevision(earlier, recipe) {
  const { source, recipe: previous } = build(earlier)
  check(previous.channel === recipe.channel)
  const gaps = previous.conditionEdition
    ? stratify({ sources: [source], steps: [{}] }, (x, y, data) => data).matched
    : null
  const was = gaps
    ? 'Earlier gaps · ' +
      gaps.map((x) => x.name + ' ' + Number(x.delta.toFixed(5))).join(', ') +
      '.'
    : 'Earlier pooled gap · ' +
      Number(previous.delta.toFixed(5)) +
      '. Comparable performance was unresolved.'
  let reason = previous.conditionEdition
    ? 'A new edition changed the grouping.'
    : 'A condition table made a matched comparison possible.'
  if (recipe.edition > previous.edition) {
    const patch = recipe.inputs.findLast((x) => x.source.locator.startsWith('OE1|patch|'))
    reason = 'A newer measurement changed the comparison.'
    if (patch) {
      const before = new Map(
        source.text
          .split('\n')
          .slice(1)
          .map((line) => line.split(','))
          .map((row) => [row[0], row[2]]),
      )
      const changes = describe(patch.source).rows
      reason = changes
        .slice(0, 3)
        .map(
          (row) =>
            row.key +
            ' changed from ' +
            before.get(row.key) +
            ' to ' +
            row.values[1] +
            ' ' +
            recipe.unit +
            '.',
        )
        .join(' ')
      if (changes.length > 3) reason += ' See the correction for all ' + changes.length + ' rows.'
    }
  }
  return reason + ' ' + was
}
// Independent reconstruction by line lookup, without using the join map or its means.
export function verifyAssembly(r) {
  const a = r.assembly
  check(
    r.visibility === 'local' &&
      a?.version === 'assembly/1' &&
      a.inputs?.length <= 10 &&
      a.methods?.length <= 2,
  )
  const earlier = r.series?.earlierInputs || []
  check(Array.isArray(earlier) && earlier.length <= 10)
  for (const ref of [...a.inputs, ...a.methods, ...earlier]) {
    check(
      /^[a-f0-9-]{36}$/.test(ref.run) &&
        Number.isInteger(ref.position) &&
        ref.position >= 0 &&
        ref.position < 10 &&
        ref.access === 'local' &&
        /^[a-f0-9]{64}$/.test(ref.record) &&
        ref.rights === 'Review required before sharing' &&
        Number.isFinite(Date.parse(ref.learned)) &&
        ['kind', 'label', 'locator', 'text'].every(
          (field) => typeof ref.source[field] === 'string',
        ) &&
        ref.source.text.length <= 30000 &&
        sha(ref.source.text) === ref.source.sha256,
    )
  }
  const methods = new Set()
  for (const ref of a.methods) {
    const result = stratify({ sources: [ref.source], steps: [{}] }, (x, y, data) => data)
    check(result.reversed && !methods.has(ref.source.sha256), 'Unsupported method precedent.')
    methods.add(ref.source.sha256)
  }
  if (r.intake) {
    const orig = describe(r.intake),
      effective = describe(a.inputs[0].source)
    check(
      orig?.role === 'measure' &&
        orig.channel === a.channel &&
        sha(r.intake.text) === r.intake.sha256 &&
        (orig.version < effective.version || equal(r.intake, a.inputs[0].source)),
    )
  }
  const { source, recipe } = build(a.inputs, a.methods)
  if (r.series) check(r.series.reason === explainRevision(earlier, recipe))
  check(
    equal(a, recipe) &&
      equal(r.sources, [source]) &&
      r.plan.method === (a.conditionEdition ? 'matched' : 'table') &&
      r.plan.group === 2 &&
      r.plan.value === 3,
  )
  const raw = a.inputs.map((x) =>
    x.source.text
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((x) => x.split(',')),
  )
  const table = source.text
    .split('\n')
    .slice(1)
    .map((x) => x.split(','))
  const right = a.conditionEdition ? raw.at(-1) : null
  for (const [id, g, v, c] of table) {
    const find = (rows) => rows.find((x) => x[0] === id)
    const original = find(raw[0])
    const current = raw
      .slice(0, raw.length - Number(!!right))
      .reverse()
      .map(find)
      .find(Boolean)
    check(original?.[1] === g && current.at(-1) === v && (!right || find(right)?.[1] === c))
  }
  const last = r.steps.at(-1)
  if (last?.done) {
    const means = (condition) =>
      a.labels.map((group) => {
        const chosen = table.filter(
          (row) => row[1] === group && (condition === undefined || row[3] === condition),
        )
        return chosen.reduce((s, x) => s + Number(x[2]), 0) / chosen.length
      })
    const pooled = means()
    check(pooled[0] - pooled[1] === a.delta)
    if (right) {
      check(
        last.artifact.pooled.delta === a.delta &&
          last.artifact.matched.length === new Set(table.map((t) => t[3])).size,
      )
      for (const item of last.artifact.matched) {
        const [x, y] = means(item.name)
        check(x - y === item.delta)
      }
    } else
      check(
        equal(
          r.steps[0].artifact.groups.map((x) => x.mean),
          pooled,
        ),
      )
  }
  return { verified: true, inputs: raw.length, rows: table.length, version: a.version }
}
