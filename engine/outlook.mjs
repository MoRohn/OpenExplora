import { createHash } from 'node:crypto'
import weights from './outlook-v1.json' with { type: 'json' }
import { predict } from './annual-policy.mjs'

export const checkpoint = 'cf3e8feb1ffde338cff4634c9f5e0b1758011b00fffdc658b50526485ef2a0dd'
export function publicPolicy() {
  if (createHash('sha256').update(JSON.stringify(weights)).digest('hex') !== checkpoint)
    throw Error('Forecast weights failed verification.')
  return structuredClone(weights)
}
export function parseSeries(sources) {
  const [header, ...lines] = (sources[0]?.text ?? '').trim().split(/\r?\n/)
  const match = /^(Year|Hour),([^,]{1,80})$/i.exec(header)
  if (!match || sources.length !== 1 || lines.length < 11 || lines.length > 120 || !match[2].trim())
    throw Error(
      'Use one CSV with 11–120 rows. Start with Year or Hour and a measurement heading with units.',
    )
  const step = match[1].toLowerCase() === 'hour' ? 6 : 1
  const values = []
  let start
  for (const [i, line] of lines.entries()) {
    const [t, v, ...rest] = line.split(',').map((x) => x.trim())
    if (!i) start = Number(t)
    if (
      rest.length ||
      !/^\d{1,6}$/.test(t) ||
      +t !== start + i * step ||
      !/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(v) ||
      Math.abs(+v) > 1e15
    )
      throw Error(
        'Check row ' +
          (i + 2) +
          '. Use consecutive years or six-hour offsets and one finite value per row. Leave gaps unfilled and choose a complete segment.',
      )
    values.push(+v)
  }
  return { start, step, unit: match[2].trim(), values, version: step === 6 ? 3 : 2 }
}
export function opening(sources) {
  const { start, step, values, version, unit } = parseSeries(sources)
  const history = values.slice(0, 10)
  return {
    checkpoint,
    unit,
    start,
    step,
    history,
    at: start + 10 * step,
    ...predict(publicPolicy(), history, version),
  }
}
const mean = (rows, f) => rows.reduce((s, r) => s + f(r), 0) / rows.length
const fmt = (n) => Number(n.toPrecision(5))
export function outlook(run, event) {
  const first = opening(run.sources)
  if (!run.steps.length)
    return event(
      'Locked the first forecast using ten readings.',
      'Reveal one observation at a time. Compare with carrying forward the last reading and the historical frequency of increases.',
      first,
    )
  const { start, step, values, version, unit } = parseSeries(run.sources)
  const policy = publicPolicy()
  const rows = []
  for (let i = 10; i < values.length; i++) {
    const f = predict(policy, values.slice(i - 10, i), version)
    const actual = values[i],
      up = +(actual > f.carry)
    const error = Math.abs(actual - f.value),
      baseError = Math.abs(actual - f.carry)
    rows.push({
      at: start + i * step,
      ...f,
      actual,
      error,
      baseError,
      brier: (f.increase - up) ** 2,
      baseBrier: (f.frequency - up) ** 2,
    })
  }
  const mae = mean(rows, (r) => r.error),
    baseline = mean(rows, (r) => r.baseError)
  const brier = mean(rows, (r) => r.brier),
    frequency = mean(rows, (r) => r.baseBrier)
  const wins = rows.filter((r) => r.error < r.baseError).length,
    losses = rows.filter((r) => r.error > r.baseError).length
  const next = { at: start + values.length * step, ...predict(policy, values.slice(-10), version) }
  const verdict =
    mae < baseline
      ? 'The forecast reduced average error.'
      : mae > baseline
        ? 'The last reading gave a smaller average error.'
        : 'Both methods had the same average error.'
  return event(
    verdict,
    'Mean absolute error was ' +
      fmt(mae) +
      ' versus ' +
      fmt(baseline) +
      ' for the last reading. Check the next observation independently.',
    {
      checkpoint,
      unit,
      step,
      rows,
      mae,
      baseline,
      brier,
      frequency,
      wins,
      losses,
      next,
      count: rows.length,
    },
    true,
  )
}
