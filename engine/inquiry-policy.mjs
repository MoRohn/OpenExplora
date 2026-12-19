// A contextual bandit over complete, feedback-dependent search procedures.
// Only compact features and verified counterfactual rewards enter training.
export const defaultRule = { signals: 1, designs: 2, papers: 1 }
const matrix = (v) => Array.from({ length: 8 }, () => Array(6).fill(v))
export function initial(kind) {
  const w = matrix(0)
  w[defaultRule[kind]][0] = 0.18
  return { w, rate: matrix(1), previous: matrix(0) }
}
export function distribution(w, x) {
  const logits = w.map((row) => row.reduce((n, a, i) => n + a * x[i], 0))
  const high = Math.max(...logits)
  const exp = logits.map((z) => Math.exp(z - high))
  const total = exp.reduce((a, b) => a + b, 0)
  return exp.map((v) => v / total)
}
export function recommendation(w, x) {
  const p = distribution(w, x)
  return p.indexOf(Math.max(...p))
}
const mean = (v) => v.reduce((x, y) => x + y, 0) / Math.max(1, v.length)
export function score(w, rows) {
  const ids = rows.map((r) => (typeof w === 'number' ? w : recommendation(w, r.x)))
  return {
    n: rows.length,
    reward: mean(rows.map((r, i) => r.rewards[ids[i]])),
    yield: mean(rows.map((r, i) => r.final[ids[i]])),
  }
}
export function bestFixed(rows) {
  const scores = matrix(0).map((_, i) => score(i, rows).reward)
  return scores.indexOf(Math.max(...scores))
}
export function gradient(w, row, imitate = false) {
  const { x, rewards: r } = row
  const p = distribution(w, x)
  const avg = p.reduce((s, u, i) => s + u * r[i], 0)
  const best = Math.max(...r),
    ties = r.filter((v) => v === best).length
  if (ties === r.length) return null
  // Marginalize over the eight policies exactly. Their complete trajectories
  // give independent returns, including late rewards after an early miss.
  return p.map((u, i) =>
    x.map((v) => v * (imitate ? Number(r[i] === best) / ties - u : u * (r[i] - avg))),
  )
}
export function improve(parent, train, probe, old = [], mode = 'recursive') {
  if (!train.length || !probe.length) throw Error('Missing independent cases.')
  const { w, rate, previous, signal, updates, skipped } = fit(parent, train, mode)
  const prior = score(parent.w, probe),
    candidate = score(w, probe),
    before = score(parent.w, old),
    after = score(w, old)
  const accepted =
    !!updates &&
    candidate.reward > prior.reward &&
    candidate.yield >= prior.yield &&
    after.reward >= before.reward &&
    after.yield >= before.yield
  return {
    accepted,
    prior,
    candidate,
    before,
    after,
    signal,
    updates,
    skipped,
    weights: w,
    state: { w: accepted ? w : parent.w, previous, rate },
  }
}

export function fit(parent, train, mode = 'recursive') {
  const { w, rate, previous } = structuredClone(parent)
  const groups = new Map()
  for (const r of train) groups.set(r.group, (groups.get(r.group) || 0) + 1)
  let skipped = 0,
    signal = 0,
    updates = 0
  for (let k = 0; k < 16; k++) {
    const g = matrix(0)
    for (const row of train) {
      const step = gradient(w, row, mode === 'supervised')
      if (!step) {
        skipped++
        continue
      }
      step.forEach((a, i) => a.forEach((v, j) => (g[i][j] += v / groups.get(row.group))))
    }
    const norm = Math.hypot(...g.flat())
    if (norm < 1e-10) break
    updates++
    signal += norm
    // Online hypergradient. An update aligned with the next reward gradient
    // earns a larger step on that coordinate. Use training rows only.
    g.forEach((a, i) =>
      a.forEach((v, j) => {
        const u = v / norm
        if (mode === 'recursive')
          rate[i][j] = Math.max(0.2, Math.min(4, rate[i][j] * Math.exp(0.8 * u * previous[i][j])))
        previous[i][j] = u
        w[i][j] = Math.max(-6, Math.min(6, w[i][j] + 0.33 * rate[i][j] * u))
      }),
    )
  }
  return { w, rate, previous, signal, updates, skipped }
}
