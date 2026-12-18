// Canonical multisets visit every permutation class once.
export function* multisets(n, max, prefix = []) {
  if (!n) yield prefix
  else for (let w = max; w; w--) yield* multisets(n - 1, w, [...prefix, w])
}
const sum = (a) => a.reduce((x, y) => x + y, 0)
export function firstFit(weights, capacity, limit) {
  const boxes = []
  for (const w of [...weights].sort((a, b) => b - a)) {
    const slot = boxes.find((b) => b.length < limit && sum(b) + w <= capacity)
    if (slot) slot.push(w)
    else boxes.push([w])
  }
  return boxes
}
// Set partitions in restricted growth order. Prune only by feasibility and
// the best feasible box count. The first feasible minimum is a certificate.
export function partition(weights, capacity, limit) {
  let best = weights.map((w) => [w])
  const bins = []
  function visit(i) {
    if (bins.length >= best.length) return
    if (i === weights.length) {
      best = bins.map((b) => b.slice())
      return
    }
    const w = weights[i]
    for (const b of bins) {
      if (b.length === limit || sum(b) + w > capacity) continue
      b.push(w)
      visit(i + 1)
      b.pop()
    }
    bins.push([w])
    visit(i + 1)
    bins.pop()
  }
  visit(0)
  return best
}
export function search(plan, size) {
  const { capacity, limit, weights } = plan
  let cases = 0
  const failures = []
  let sample
  for (const list of weights.length ? [weights] : multisets(size, capacity)) {
    const baseline = firstFit(list, capacity, limit),
      optimal = partition(list, capacity, limit)
    cases++
    sample = { list, baseline, optimal }
    if (baseline.length > optimal.length) failures.push(sample)
  }
  return { size, cases, failures, witness: failures[0] ?? (weights.length ? sample : null) }
}
