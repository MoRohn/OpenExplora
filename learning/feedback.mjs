// Learn the update rule on earlier episodes. Its parameters stay frozen
// during transfer, while each learner can still react to its own observations.
import { methods, weights, blend, quantile, propose, losses } from '../engine/adaptation.mjs'
const zero = () => methods.map(() => 0)
const width = 7
export const start = (size = width) => [0, 1].map(() => methods.map(() => Array(size).fill(0)))
export function examples(xs, policy) {
  if (
    xs.length < 11 ||
    xs.length > 120 ||
    !xs.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e15)
  )
    throw Error('Invalid learning episode')
  const history = [0, 1].map(() => ({
    weekly: Array.from({ length: 28 }, zero),
    total: zero(),
    recent: zero(),
    phase: [zero(), zero(), zero(), zero()],
  }))
  const rows = []
  for (let t = 10; t < xs.length; t++) {
    const context = propose(xs.slice(0, t), 3, policy)
    const phase = t % 4
    const x = history.map((h) =>
      methods.map((_, a) => [
        1,
        h.recent[a],
        h.phase[phase][a],
        Math.tanh(h.total[a]),
        h.weekly[t % 28][a] * 3,
        h.weekly[(t + 27) % 28][a] * 2,
        Number(t >= 28),
      ]),
    )
    const base = history.map((h) => h.total.slice())
    const actual = xs[t]
    const costs = context.level.map((v, i) => losses(context, actual, v, context.direction[i]))
    rows.push({ context, x, base, costs, actual })
    history.forEach((h, j) => {
      const mean = costs.reduce((s, c) => s + c[j], 0) / costs.length
      costs.forEach((c, i) => {
        const regret = mean - c[j]
        h.weekly[t % 28][i] += regret
        h.total[i] += regret
        h.recent[i] = 0.8 * h.recent[i] + regret
        h.phase[phase][i] += regret
      })
    })
  }
  return rows
}
function distribution(w, r, j) {
  return weights(w.map((a, i) => a.reduce((s, v, k) => s + v * r.x[j][i][k], r.base[j][i])))
}
export function forecastLoss(model, row) {
  const { context: c, actual } = row
  const l = distribution(model[0], row, 0),
    d = distribution(model[1], row, 1)
  return losses(c, actual, quantile(c.level, l), blend(c.direction, d))
}
function average(w, rows) {
  const total = [0, 0]
  for (const row of rows) forecastLoss(w, row).forEach((v, j) => (total[j] += v / rows.length))
  return total
}
// The fixed controller can learn an initial preference for each action.
// Its reinforcement step remains -loss. The recursive one also learns
// corrections to the update from fast, same-phase and cumulative regrets.
export function evolve(parent, train, probe, old = [], mode = 'recursive') {
  if (!train.length || !probe.length) throw Error('Require separate training and qualification')
  const size = parent[0][0].length
  const span = mode === 'fixed' ? 1 : mode === 'original' ? 4 : size
  const w = structuredClone(parent)
  const signal = [0, 0]
  for (let epoch = 0; epoch < 12; epoch++) {
    const g = start(size)
    for (const r of train)
      for (const j of [0, 1]) {
        const p = distribution(w[j], r, j)
        const loss = r.costs.map((c) => c[j])
        const mean = blend(loss, p)
        const predicted = blend(r.context.direction, p)
        const rise = +(r.actual > r.context.last)
        const best = Math.min(...loss)
        const count = loss.filter((l) => l === best).length
        p.forEach((v, i) => {
          // Exact finite-policy gradient for value, two independent draws
          // for the Brier objective. Imitation only sees the best action(s).
          const advantage =
            mode === 'supervised'
              ? (loss[i] === best ? 1 / count : 0) - v
              : j === 0
                ? v * (mean - loss[i])
                : 2 * v * (rise - predicted) * (r.context.direction[i] - predicted)
          for (let k = 0; k < span; k++) g[j][i][k] += advantage * r.x[j][i][k]
        })
      }
    g.forEach((head, j) => {
      const norm = Math.hypot(...head.flatMap((v) => v.slice(0, span)))
      if (norm < 1e-10) return
      signal[j] += norm
      head.forEach((a, i) =>
        a.forEach((v, k) => {
          if (k < span) w[j][i][k] = Math.max(-6, Math.min(6, w[j][i][k] + (0.45 * v) / norm))
        }),
      )
    })
  }
  const prior = average(parent, probe),
    candidate = average(w, probe),
    before = average(parent, old),
    after = average(w, old)
  const accepted = signal.map((v, j) => v > 0 && candidate[j] < prior[j] && after[j] <= before[j])
  return {
    state: w.map((v, j) => (accepted[j] ? v : parent[j])),
    candidateWeights: w,
    prior,
    candidate,
    before,
    after,
    accepted,
    signal,
  }
}
