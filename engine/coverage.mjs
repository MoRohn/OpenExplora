// Hourly event counts. Calendar arithmetic uses UTC to avoid host time zone changes.
import { createHash } from 'node:crypto'
import { snapshots } from './hours-manifest.mjs'
const sha = (text) => createHash('sha256').update(text).digest('hex')
const check = (ok) => {
  if (!ok)
    throw Error(
      'Use 14 complete consecutive days in order with Date,Hour,Count,Operating. Supply hours 0–23, whole counts and Yes, No or ? for every hour. Closed hours must have zero events.',
    )
}
const day = 86400000
export function hours(source) {
  const [head, ...lines] = source.text.trim().split(/\r?\n/)
  const unit = /^Date,Hour,([a-zA-Z][a-zA-Z ]{0,36}),Operating$/.exec(head)?.[1]
  check(unit && lines.length === 336)
  const start = Date.parse(lines[0].split(',')[0] + 'T00:00:00Z')
  check(Number.isFinite(start))
  const rows = lines.map((line, i) => {
    const [date, h, n, flag, ...extra] = line.split(',')
    check(
      !extra.length &&
        date === new Date(start + Math.floor(i / 24) * day).toISOString().slice(0, 10) &&
        h === String(i % 24) &&
        /^(0|[1-9]\d{0,8})$/.test(n) &&
        ['Yes', 'No', '?'].includes(flag) &&
        (flag !== 'No' || n === '0'),
    )
    return { date, h: +h, n: +n, flag }
  })
  return { rows, unit, start, study: snapshots[sha(source.text)] || null }
}
export function validateHours(sources, window) {
  check([1, 2].includes(sources.length) && ['all', 'morning', 'evening'].includes(window))
  const [a, b] = sources.map(hours)
  if (b && (a.unit !== b.unit || Math.abs(a.start - b.start) < 14 * day))
    throw Error('Use non-overlapping periods with the same unit.')
}
export function correction(old, s) {
  try {
    const fresh = hours(s),
      earlier = hours(old),
      replacement = fresh.rows
    return (
      s.kind === 'Correction' &&
      s.locator === 'Hours revision ' + old.sha256 &&
      old.sha256 === sha(old.text) &&
      s.sha256 === sha(s.text) &&
      earlier.unit === fresh.unit &&
      earlier.start === fresh.start &&
      earlier.rows.some((r, i) => r.n !== replacement[i].n || r.flag !== replacement[i].flag)
    )
  } catch {
    return false
  }
}
const direction = ([x, y]) => Math.sign(y - x)
const change = ([x, y]) =>
  x === y
    ? 'held steady'
    : (y > x ? 'rose' : 'fell') +
      (x ? ' ' + Math.abs(((y - x) * 100) / x).toFixed(1) + '%' : ' from zero')
function compare(source, window) {
  const { unit, rows, study } = hours(source)
  const slots = rows.slice(0, 168).flatMap((r, i) => {
    const v = rows[i + 168]
    if (
      (window === 'morning' && (r.h < 7 || r.h > 9)) ||
      (window === 'evening' && (r.h < 17 || r.h > 19))
    )
      return []
    return [{ a: r, b: v, keep: r.flag === 'Yes' && v.flag === 'Yes' }]
  })
  const matched = slots.filter((x) => x.keep)
  const sum = (list) => ['a', 'b'].map((k) => list.reduce((s, x) => s + x[k].n, 0))
  const raw = sum(slots),
    paired = sum(matched)
  const unknown = slots.some((x) => [x.a.flag, x.b.flag].includes('?'))
  const closed = [
    ...new Set(slots.flatMap((x) => [x.a, x.b].filter((r) => r.flag === 'No').map((r) => r.date))),
  ].sort()
  const valid = matched.length > 0 && !unknown
  return {
    unit,
    study,
    from: rows[0].date,
    to: rows.at(-1).date,
    raw,
    paired,
    unknown,
    valid,
    closed,
    slots,
    count: matched.length,
    eligible: slots.length,
    change: change(raw),
    adjusted: valid ? change(paired) : 'unresolved',
    reversal: valid ? direction(raw) * direction(paired) < 0 : null,
  }
}
// Compare within-group shares. A partial day would distort the whole daily profile.
function dailyPattern(source) {
  const { rows } = hours(source)
  const days = [],
    excluded = []
  for (let i = 0; i < rows.length; i += 24) {
    const date = rows[i].date,
      block = rows.slice(i, i + 24)
    if (block.some((x) => x.flag !== 'Yes')) {
      excluded.push(date)
      continue
    }
    const weekend = [0, 6].includes(new Date(date + 'T00:00:00Z').getUTCDay())
    days.push({ date, weekend, counts: block.map((x) => x.n) })
  }
  const sum = (arr) => arr.reduce((x, y) => x + y, 0)
  function profile(omit) {
    const groups = [false, true].map((weekend) => {
      const use = days.filter((x) => x.weekend === weekend && x.date !== omit)
      const counts = Array.from({ length: 24 }, (_, h) => sum(use.map((x) => x.counts[h])))
      const total = sum(counts)
      const share = (lo, hi) => (total ? sum(counts.slice(lo, hi + 1)) / total : null)
      return { days: use.length, counts, total, morning: share(7, 9), afternoon: share(13, 18) }
    })
    const [wd, we] = groups
    const pattern =
      wd.total && we.total
        ? [Math.sign(wd.morning - we.morning), Math.sign(we.afternoon - wd.afternoon)]
        : null
    return { groups, pattern }
  }
  const full = profile()
  const checks = days.map(({ date }) => {
    const { pattern } = profile(date)
    return {
      date,
      pattern,
      agrees: !!full.pattern && !!pattern && pattern.every((n, i) => n === full.pattern[i]),
    }
  })
  return { ...full, excluded, checks, stable: checks.filter((x) => x.agrees).length }
}
export function coverage(r, event) {
  const {
    sources,
    steps,
    plan: { window },
  } = r
  const city = r.plan.city
  const ref = sources[1] && compare(sources[1], window)
  const priorPattern = city && sources[1] ? dailyPattern(sources[1]).pattern : null
  const prediction = ref?.valid
    ? {
        from: ref.from,
        raw: ref.raw,
        paired: ref.paired,
        adjusted: ref.adjusted,
        reversal: ref.reversal,
      }
    : null
  if (!steps.length && city)
    return event(
      priorPattern
        ? 'Predict the same weekday and weekend timing differences seen in the earlier log.'
        : 'More weekday trips may simply reflect the extra weekdays.',
      'Compare the city’s full-year rental counts and station network. Test timing with shares instead of totals.',
      { prediction, priorPattern, window, city },
    )
  if (!steps.length)
    return event(
      prediction
        ? 'The earlier comparison ' +
            (prediction.reversal ? 'reversed' : 'kept or flattened') +
            ' the direction. Predict the same pattern if closures affect a similar mix of hours.'
        : 'The simplest explanation is that both weeks offered the same opportunity to record events.',
      'Compare recorded totals. Then match hours before accepting that direction.',
      {
        prediction,
        window,
        reason:
          'Check operating flags first. A single closure can change a weekly comparison without any change in demand.',
      },
    )
  const a = compare(sources[0], window)
  if (steps.length === 1 && city) {
    const { early, later } = city
    const growth = {
      rides: later.ridesApprox / early.rides,
      stations: later.stationsApprox / early.stations,
    }
    return event(
      'Annual rentals reached about ' +
        growth.rides.toFixed(1) +
        ' times their 2016 level in 2024.',
      'Compare the distribution of weekday and weekend rides on complete service days.',
      { growth, raw: a.raw, closed: a.closed },
    )
  }
  if (steps.length === 2 && city) {
    const profile = dailyPattern(sources[0])
    return event(
      profile.pattern
        ? 'Compared ' +
            profile.groups[0].days +
            ' weekdays with ' +
            profile.groups[1].days +
            ' weekend days.'
        : 'The log cannot support a timing comparison.',
      'Remove one full day at a time, then check whether interrupted service changes the weekly trend.',
      { profile, paired: a.paired, count: a.count, unknown: a.unknown },
    )
  }
  if (steps.length === 1)
    return event(
      'Recorded ' + a.unit.toLowerCase() + ' ' + a.change + '.',
      'Pair the same weekday and hour, seven days apart. Keep genuine zeros.',
      { raw: a.raw, closed: a.closed },
    )
  if (steps.length === 2)
    return event(
      a.count + ' of ' + a.eligible + ' pairs were operating in both weeks.',
      'Omit one weekday at a time to test whether one day drives the direction.',
      { paired: a.paired, count: a.count, unknown: a.unknown },
    )
  const checks = []
  for (const date of new Set(a.slots.map((x) => x.a.date))) {
    const keep = a.slots.filter((x) => x.keep && x.a.date !== date)
    const totals = ['a', 'b'].map((k) => keep.reduce((s, x) => s + x[k].n, 0))
    checks.push({
      date,
      totals,
      agrees: keep.length > 0 && direction(totals) === direction(a.paired),
    })
  }
  const stable = checks.filter((x) => x.agrees).length
  const title = a.valid
    ? a.unit + ' ' + a.adjusted + ' in comparable hours.'
    : 'The hours cannot settle this comparison.'
  const next = a.unknown
    ? 'Confirm the unknown operating flags.'
    : !a.valid
      ? 'Supply a period with overlapping service.'
      : a.study && a.study !== '2018-11'
        ? 'Repeat this test in November, when different days were lost.'
        : 'Check weather and holiday differences in the paired hours before explaining the change.'
  const profile = city && steps[2].artifact.profile
  const repeats =
    priorPattern && profile.pattern ? priorPattern.every((v, i) => v === profile.pattern[i]) : null
  return event(
    city
      ? !profile.pattern
        ? 'Too few complete days to compare riding patterns.'
        : profile.pattern.every((x) => x === 1)
          ? 'Mornings matter more on weekdays, afternoons on weekends.'
          : 'The two riding patterns do not split cleanly.'
      : title,
    city && a.study && a.study !== '2018-11'
      ? 'Do the same weekday and weekend patterns appear in November, even if the weekly trend changes?'
      : next,
    {
      ...a,
      ...(city
        ? { city: { profile, growth: steps[1].artifact.growth, priorPattern, repeats } }
        : {}),
      prediction,
      checks,
      stable,
      transfer: prediction && a.valid ? prediction.reversal === a.reversal : null,
    },
    true,
  )
}
