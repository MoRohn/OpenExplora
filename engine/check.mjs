// Independent generator (ascending odometer), baseline (residual capacity)
// and exact cover DP. No calls into the optimizer.
export function* ordered(n, c) {
  const a = Array(n).fill(1)
  for (;;) {
    yield [...a].reverse()
    let i = n - 1
    while (i >= 0 && a[i] === c) i--
    if (i < 0) return
    a.fill(a[i] + 1, i)
  }
}
export function minimum(a, c, k) {
  const count = 1 << a.length,
    costs = new Uint8Array(count)
  for (let m = 1; m < count; m++) {
    let w = 0,
      n = 0
    for (let i = 0; i < a.length; i++)
      if ((m >> i) & 1) {
        n++
        w += a[i]
      }
    if (w <= c && n <= k) {
      costs[m] = 1
      continue
    }
    costs[m] = a.length
    // One side of each bipartition must contain the lowest set bit.
    for (let s = (m - 1) & m; s; s = (s - 1) & m) {
      if (s & (m & -m)) costs[m] = Math.min(costs[m], costs[s] + costs[m ^ s])
    }
  }
  return costs[count - 1]
}
export function baseline(a, c, k) {
  const bins = [],
    free = []
  for (const w of a) {
    let j = 0
    while (j < bins.length && (free[j] < w || bins[j].length >= k)) j++
    if (!bins[j]) {
      bins.push([])
      free.push(c)
    }
    bins[j].push(w)
    free[j] -= w
  }
  return bins
}
export function checkLevel(plan, level) {
  const { capacity: c, limit: k, weights } = plan
  const failures = new Map(level.failures.map((f) => [String(f.list), f]))
  let cases = 0,
    hits = 0
  for (const a of weights.length ? [weights] : ordered(level.size, c)) {
    cases++
    const b = baseline(a, c, k),
      optimum = minimum(a, c, k)
    const fail = b.length > optimum
    if (fail) hits++
    const item = fail ? failures.get(String(a)) : weights.length ? level.witness : null
    if (!fail && !weights.length) continue
    if (
      !item ||
      JSON.stringify(b) !== JSON.stringify(item.baseline) ||
      String(a) !== String(item.list) ||
      item.optimal.length !== optimum ||
      item.optimal.some(
        (box) => !box.length || box.length > k || box.reduce((x, y) => x + y, 0) > c,
      ) ||
      String(item.optimal.flat().sort((x, y) => y - x)) !== String(a)
    )
      throw Error('Invalid packing or missing counterexample')
  }
  if (
    cases !== level.cases ||
    hits !== level.failures.length ||
    (!weights.length && JSON.stringify(level.witness) !== JSON.stringify(level.failures[0] ?? null))
  )
    throw Error('Case totals or witness differ')
  return { cases, hits }
}
