// Bounded full-feedback learning. Each decision has two independent heads.
// Once a value is revealed we can score *every* proposed action exactly.
import { predict } from './annual-policy.mjs'
import { createHash } from 'node:crypto'
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)]
export const weights = (zs) => {
  const high = Math.max(...zs)
  const e = zs.map((z) => Math.exp(z - high))
  const sum = e.reduce((a, b) => a + b)
  return e.map((x) => x / sum)
}
export const blend = (xs, w) => xs.reduce((s, x, i) => s + w[i] * x, 0)
export function quantile(xs, w) {
  let left = 0.5
  for (const i of xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b])) {
    left -= w[i]
    if (left <= 1e-12) return xs[i]
  }
  throw Error('Invalid action distribution')
}
export const methods = [
  'carry',
  'shipped',
  'seasonal',
  'phase',
  'shift',
  'week',
  'recent',
  'conditional',
  'change',
]
const rates = [
  [0, 1],
  [1, 1],
  [4, 1],
  [10, 1],
  [4, 0.88],
  [2, 0.98],
]
export const controls = [
  'carry',
  'shipped',
  'threeDeltas',
  'seasonal',
  'uniform',
  'fixed',
  'recursive',
]
const signature = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
export function propose(h, version, policy) {
  const n = h.length,
    last = h.at(-1)
  const prior = h.slice(-10)
  const f = predict(policy, prior, version)
  const step = version === 3 ? 4 : 1
  const daily = h[n - step]
  const week = h[n - 7 * step] ?? daily
  const indexes = []
  for (let j = n - step; j >= 1 && indexes.length < 14; j -= step) indexes.push(j)
  const phase = indexes.map((j) => h[j]),
    shifts = indexes.map((j) => h[j] - h[j - 1])
  const pct = (xs) => (xs.filter((v) => v > last).length + 0.5) / (xs.length + 1)
  const change = prior.slice(1).map((v, j) => v - prior[j])
  const scale = mean(change.map(Math.abs))
  const typical = median(phase)
  const shift = median(shifts)
  const recent = h.slice(-5)
  const past = h.slice(-28)
  const close = indexes
    .toSorted((a, b) => Math.abs(h[a - 1] - last) - Math.abs(h[b - 1] - last))
    .slice(0, 5)
    .map((j) => h[j])
  const trend = median(change)
  const selected = change.slice(-3).every((x) => x * change.at(-1) > 0)
  return {
    scale,
    last,
    selected,
    level: [
      last,
      f.value,
      daily,
      typical,
      last + shift,
      week,
      median(recent),
      median(close),
      last + trend,
    ],
    direction: [
      f.frequency,
      f.increase,
      daily > last ? 0.8 : 0.2,
      pct(phase),
      pct(shifts.map((x) => last + x)),
      week > last ? 0.8 : 0.2,
      pct(past),
      pct(close),
      pct(recent),
    ],
  }
}
export function losses({ last, scale }, actual, value, increase) {
  const error = Math.abs(value - actual)
  return [error ? error / (scale + error) : 0, (increase - Number(actual > last)) ** 2]
}
function layer() {
  return { arms: rates.map(() => methods.map(() => 0)), meta: rates.map(() => 0) }
}
function decide(layer, xs, probability) {
  const mix = probability ? blend : quantile
  const votes = layer.arms.map((z) => mix(xs, weights(z)))
  const distribution = weights(layer.meta)
  const recursive = mix(votes, distribution)
  return { votes, recursive, distribution }
}
function feedback(layer, armLoss, voteLoss) {
  // Exponentiated gradient (negative loss), with distinct memory horizons.
  // The outer learner sees the loss of each updater's actual proposal.
  layer.arms.forEach((row, k) => {
    const [eta, discount] = rates[k]
    row.forEach((v, i) => (row[i] = discount * v - eta * armLoss[i]))
    layer.meta[k] -= 3 * voteLoss[k]
  })
}
export function episode(values, version, policy) {
  if (
    ![2, 3].includes(version) ||
    values.length < 10 ||
    values.length > 120 ||
    !values.every((x) => Number.isFinite(x) && Math.abs(x) <= 1e15)
  )
    throw Error('Invalid adaptation history')
  const level = layer(),
    direction = layer(),
    rows = []
  for (let i = 10; i <= values.length; i++) {
    const c = propose(values.slice(0, i), version, policy)
    const l = decide(level, c.level, false),
      d = decide(direction, c.direction, true)
    const pair = (k) => [c.level[k], c.direction[k]]
    const forecasts = [
      pair(0),
      pair(1),
      pair(+c.selected),
      pair(2),
      [l.votes[0], d.votes[0]],
      [l.votes[1], d.votes[1]],
      [l.recursive, d.recursive],
    ]
    const choice = {
      value: l.recursive,
      increase: d.recursive,
      prior: signature([level, direction]),
      level: l.distribution,
      direction: d.distribution,
    }
    if (i === values.length) return { rows, next: choice }
    const actual = values[i]
    const score = (a, b) => a.map((x, j) => losses(c, actual, x, b[j]))
    const arms = score(c.level, c.direction),
      votes = score(l.votes, d.votes)
    for (const [j, state] of [level, direction].entries())
      feedback(
        state,
        arms.map((r) => r[j]),
        votes.map((r) => r[j]),
      )
    rows.push({
      ...choice,
      actual,
      errors: Object.fromEntries(forecasts.map((p, j) => [controls[j], losses(c, actual, ...p)])),
    })
  }
}
export function comparison(values, version, policy) {
  const { rows, next } = episode(values, version, policy)
  const scores = Object.fromEntries(
    controls.map((k) => [k, [0, 1].map((j) => mean(rows.map((r) => r.errors[k][j])))]),
  )
  return {
    version: 'feedback/1',
    rates,
    scores,
    next,
    rows: rows.map(({ errors, ...row }) => ({ ...row, loss: errors.recursive })),
  }
}
