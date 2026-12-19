// Private within-run policy iteration. The portable trial remains frozen.
import { prepare, parseInquiry, choose, progress, menus } from './inquiry.mjs'
import { initial, recommendation, fit } from './inquiry-policy.mjs'
export const start = (kind) => Array.from({ length: 3 }, () => initial(kind))
export function problem(row, group) {
  const d = parseInquiry([row]),
    p = prepare(row.question, d)
  const value = progress(p, d.answers)
  return { group, block: row.group, p, value, reveal: (i) => ({ i, y: d.answers[i] }) }
}
export function next(states, p, path) {
  const phase = !path.length
    ? 0
    : p.kind === 'designs'
      ? path.length < p.budget / 2
        ? 1
        : 2
      : path.some((v) => v.y === 1)
        ? 2
        : 1
  const rule = typeof states === 'number' ? states : recommendation(states[phase].w, p.features)
  return { phase, rule, i: choose(p, path, rule) }
}
export function walk(states, { group, p, value, reveal }, feedback) {
  const path = [],
    rules = []
  let total = 0,
    prior = 0
  while (path.length < p.budget) {
    const { phase, rule, i } = next(states, p, path)
    rules.push(rule)
    if (feedback) {
      // Alternatives are for gradient estimation only. Only the selected
      // observation is appended to the trajectory seen by the next decision.
      const choices = menus[p.kind].map((_, r) => choose(p, path, r))
      const rewards = choices.map(
        (j) => ((value([...path, reveal(j)]) - prior) * (p.budget - path.length)) / p.budget,
      )
      feedback[phase].push({ group, x: p.features, rewards })
    }
    path.push(reveal(i))
    prior = value(path)
    total += prior
  }
  return { reward: total / p.budget, yield: prior, rules }
}
export function mean(rows) {
  return {
    n: rows.length,
    ...Object.fromEntries(
      ['reward', 'yield'].map((k) => [
        k,
        rows.reduce((a, r) => a + r[k], 0) / Math.max(1, rows.length),
      ]),
    ),
  }
}
export function iterate(parent, train, gate, old, mode) {
  if (!train.length || !gate.length) throw Error('Missing independent cases.')
  const feedback = [[], [], []]
  for (const row of train) walk(parent, row, feedback)
  const candidate = feedback.map((examples, i) => {
    const { w, rate, previous } = fit(parent[i], examples, mode)
    return { w, rate, previous }
  })
  const score = (states, rows) => mean(rows.map((row) => walk(states, row)))
  const prior = score(parent, gate),
    trial = score(candidate, gate),
    before = score(parent, old),
    after = score(candidate, old)
  const accepted =
    trial.reward > prior.reward &&
    trial.yield >= prior.yield &&
    after.reward >= before.reward &&
    after.yield >= before.yield
  return {
    accepted,
    prior,
    trial,
    before,
    after,
    counts: feedback.map((a) => a.length),
    state: accepted ? candidate : parent,
  }
}
