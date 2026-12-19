// Full-feedback contextual bandits. Evaluate every possible action on a
// closed historical case, then differentiate the exact expected reward.
import { probabilities } from '../engine/annual-policy.mjs'
export function random(seed) {
  let x = seed >>> 0
  return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296
}
export function score(model, rows) {
  if (!rows.length) throw Error('Missing probes')
  let level = 0,
    direction = 0
  for (const c of rows) {
    const { action, p } = probabilities(model, c)
    level += c.loss[action]
    direction += (p - c.rise) ** 2
  }
  return { level: level / rows.length, direction: direction / rows.length }
}
export const controls = () => [
  { name: 'uniform', n: 0, total: 0 },
  { name: 'contrast', n: 0, total: 0 },
]
function choose(arms) {
  const total = arms.reduce((s, a) => s + a.n, 0)
  const ucb = (a) => (a.n ? a.total / a.n + 0.02 * Math.sqrt(Math.log(1 + total) / a.n) : Infinity)
  return arms.reduce((a, b) => (ucb(a) >= ucb(b) ? a : b))
}
function step(model, rows, rng, arm, supervised, rate, entropy, freeze) {
  const grad = {
      level: model.level.map((w) => w.map(() => 0)),
      direction: model.direction.map(() => 0),
    },
    batch = 64
  for (let i = 0; i < batch; i++) {
    let c = rows[Math.floor(rng() * rows.length)]
    // Spend half the contrast budget on cases where a different action
    // would most change reward. Probe labels are never sampled.
    if (arm === 'contrast' && i % 2) {
      const other = rows[Math.floor(rng() * rows.length)]
      const spread = (r) => Math.max(...r.loss) - Math.min(...r.loss)
      if (spread(other) > spread(c)) c = other
    }
    const { mix, p } = probabilities(model, c)
    const avg = mix.reduce((s, v, k) => s + c.loss[k] * v, 0)
    // A KL penalty against uniform play keeps close alternatives in contention.
    const logs = mix.map((v) => Math.log(Math.max(1e-15, v)))
    const kl = mix.reduce((s, v, k) => s + v * logs[k], 0)
    const winner = c.loss.indexOf(Math.min(...c.loss))
    for (let k = 0; k < mix.length; k++) {
      const g = supervised
        ? +(k === winner) - mix[k]
        : mix[k] * (avg - c.loss[k] + entropy * (kl - logs[k]))
      for (let j = 0; j < c.features.length; j++) grad.level[k][j] += g * c.features[j]
    }
    // Two independent Bernoulli actions a,b earn -(a-y)(b-y).
    // Their expected return is exactly negative Brier loss.
    const g = (c.rise - p) * (supervised ? 1 : 2 * p * (1 - p))
    for (let j = 0; j < c.features.length; j++) grad.direction[j] += g * c.features[j]
  }
  for (let k = 0; k < model.level.length; k++)
    for (let j = freeze; j < model.direction.length; j++)
      model.level[k][j] += (grad.level[k][j] * (supervised ? 0.08 : 1.4) * rate) / batch
  for (let j = freeze; j < model.direction.length; j++)
    model.direction[j] += (grad.direction[j] * (supervised ? 0.05 : 0.13) * rate) / batch
}
export function improve({
  parent,
  train,
  probe,
  seed,
  arms = controls(),
  mode = 'adaptive',
  steps = 120,
  rate = 0.45,
  entropy = 0.018,
  freeze = 0,
}) {
  if (!train.length || !probe.length) throw Error('Separate training and probe cases required')
  const candidate = structuredClone(parent),
    rng = random(seed)
  arms = structuredClone(arms)
  const arm = mode === 'adaptive' ? choose(arms) : arms[0]
  for (let i = 0; i < steps; i++)
    step(candidate, train, rng, arm.name, mode === 'supervised', rate, entropy, freeze)
  const before = score(parent, probe),
    after = score(candidate, probe)
  const accepted = {}
  for (const role of ['level', 'direction']) {
    accepted[role] = after[role] < before[role] - 1e-8
    if (!accepted[role]) candidate[role] = parent[role]
  }
  arm.n++
  arm.total += before.level - after.level + before.direction - after.direction
  return { model: candidate, arms, arm: arm.name, before, after, accepted, steps }
}
