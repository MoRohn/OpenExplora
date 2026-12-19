// Explicit register contract. An edition is a complete policy, even when
// it supersedes an earlier rule. Never infer an effective date from ingestion.
import { createHash } from 'node:crypto'
const digest = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex')
const key = /^[A-Z][A-Z0-9._:/-]{0,47}$/
export const date = (s) =>
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s
const check = (ok, message) => {
  if (!ok) throw Error(message)
}
export function parseRegister(text) {
  const [header, ...lines] = text.trim().split(/\r?\n/)
  const unit = header.match(/^Register,As of,Period,Row,([^,]{1,60}),Status$/i)?.[1]
  if (unit) {
    check(lines.length >= 2 && lines.length <= 180, 'Use 2–180 register readings.')
    const ids = new Set(),
      groups = new Set()
    let scope, at
    const rows = lines.map((line, i) => {
      const cells = line.split(',').map((x) => x.trim())
      const [code, day, period, id, v, status] = cells
      scope ??= code
      at ??= day
      check(
        cells.length === 6 &&
          key.test(code) &&
          code === scope &&
          date(day) &&
          day === at &&
          period &&
          id &&
          !ids.has(JSON.stringify([period, id])) &&
          /^(final|provisional)$/i.test(status) &&
          /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(v) &&
          Math.abs(+v) <= 1e12,
        'Check register, date, row, value and status on line ' + (i + 2) + '.',
      )
      ids.add(JSON.stringify([period, id]))
      groups.add(period)
      return {
        line: i + 2,
        period,
        id,
        value: +v,
        provisional: status.toLowerCase() === 'provisional',
      }
    })
    check(groups.size === 2, 'Use two periods in chronological order.')
    return { scope, at, unit, groups: [...groups], rows, role: 'measurements' }
  }
  const rule = text
    .trim()
    .match(
      /^([A-Z][A-Z0-9._:/-]{0,47}) Edition ([1-9]\d{0,5})\.\s+(Include|Discard|Exclude) provisional observations\.\s+Effective (\d{4}-\d\d-\d\d)(?: until (\d{4}-\d\d-\d\d))?\.(?:\s+Replaces edition ([1-9]\d{0,5})\.)?$/i,
    )
  if (!rule) return null
  const [, scope, version, verb, from, until, prior] = rule
  check(
    key.test(scope) &&
      date(from) &&
      (!until || (date(until) && from < until)) &&
      (!prior || +prior < +version),
    'Check the edition and its effective interval.',
  )
  return {
    scope,
    version: +version,
    from,
    until: until || null,
    prior: prior ? +prior : null,
    include: verb.toLowerCase() === 'include',
    role: 'policy',
  }
}
const num = (x) => String(+x.toFixed(5))
function compute(t, include) {
  const groups = t.groups.map((period) => {
    const all = t.rows.filter((r) => r.period === period)
    const kept = all.filter((r) => include || !r.provisional)
    const sum = kept.reduce((a, r) => a + r.value, 0)
    return {
      period,
      sum,
      count: kept.length,
      total: all.length,
      mean: kept.length ? sum / kept.length : null,
    }
  })
  const [a, b] = groups.map((g) => g.mean)
  const delta = a === null || b === null ? null : b - a
  const percent = delta === null || a <= 0 ? null : (100 * delta) / a
  const direction = delta === null ? 'unknown' : delta === 0 ? 'same' : delta < 0 ? 'fall' : 'rise'
  const title =
    delta === null
      ? 'A period has no eligible readings'
      : num(a) +
        ' → ' +
        num(b) +
        ' ' +
        t.unit +
        ' · ' +
        (delta === 0
          ? 'unchanged'
          : (delta < 0 ? 'down' : 'up') +
            (percent === null ? '' : ' ' + num(Math.abs(percent)) + '%'))
  return {
    include,
    groups,
    direction,
    percent,
    title,
    excluded: t.rows.filter((r) => !include && r.provisional).map((r) => r.line),
  }
}
export function decide(entries, at) {
  const tables = entries.filter((x) => x.role === 'measurements' && x.at === at)
  check(tables.length, 'Missing register readings for this date.')
  const t = tables[0]
  check(
    tables.every((x) => x.scope === t.scope),
    'Use one register per comparison.',
  )
  const conflict = tables.some((x) => digest([x.unit, x.rows]) !== digest([t.unit, t.rows]))
  const policies = entries.filter(
    (x) => x.role === 'policy' && x.scope === t.scope && x.from <= at && (!x.until || at < x.until),
  )
  const versions = new Set(policies.map((x) => x.prior))
  const active = policies.filter((x) => !versions.has(x.version))
  const include = compute(t, true),
    discard = compute(t, false)
  const reason = conflict
    ? 'Conflicting measurements'
    : !active.length
      ? 'Missing governing edition'
      : active.some((r) => r.include !== active[0].include)
        ? 'Conflicting governing editions'
        : null
  const result = reason ? null : active[0].include ? include : discard
  const needed = conflict
    ? 'Supply the authoritative readings for ' + t.scope + '.'
    : reason
      ? 'Find the rule for provisional readings on ' + at + ' in ' + t.scope + '.'
      : result.direction === 'unknown'
        ? 'Obtain an eligible reading for each period.'
        : 'Verify the flagged rows and the effective date before acting.'
  const receipt = {
    scope: t.scope,
    at,
    unit: t.unit,
    reason,
    result,
    needed,
    alternatives: conflict ? [] : [include, discard],
    flagged: t.rows.filter((r) => r.provisional),
    title: result?.title || 'Direction unresolved',
    active: active.map((x) => x.id),
    superseded: policies.filter((x) => versions.has(x.version)).map((x) => x.id),
    measurements: tables.map((x) => x.id),
  }
  return {
    ...receipt,
    version: 'register/1',
    snapshot: digest([receipt, entries.map((e) => e.digest)]),
  }
}
export function registerData(sources) {
  const entries = sources.map((s, id) => ({ ...parseRegister(s.text), id, digest: s.sha256 }))
  const t = entries.find((x) => x.role === 'measurements')
  check(
    t &&
      entries.every(
        (x) => x.role && x.scope === t.scope && (x.role !== 'measurements' || x.at === t.at),
      ),
    'Use a single dated register and complete rules for the same register. Example rule: T43 Edition 1. Include provisional observations. Effective 2026-12-01.',
  )
  return { entries, t }
}
export function register(run, event) {
  const { entries, t } = registerData(run.sources)
  if (!run.steps.length)
    return event(
      'Found ' + t.rows.length + ' readings for ' + t.scope + '.',
      'Compare both treatments of provisional rows and check the governing edition.',
      { entries },
    )
  const a = decide(entries, t.at)
  return event(a.title, a.needed, a, true)
}
