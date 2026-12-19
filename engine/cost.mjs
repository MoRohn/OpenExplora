// Post-selection audit of a changed objective. Reproduce both absolute costs
// separately from the accuracy metric used to select the initial comparison.
import { ordered, minimum, baseline } from './check.mjs'
import { firstFit, partition } from './packing.mjs'

export function boxCost(n, c) {
  if (![6, 7].includes(n) || ![14, 15].includes(c)) throw Error('Unsupported cost audit')
  const out = {
    n,
    capacity: c,
    total: 0,
    moreBoxes: 0,
    fewerBoxes: 0,
    sameBoxes: 0,
    raisedOptimum: 0,
    removedFailures: 0,
    removedAtSameCost: 0,
  }
  for (const list of ordered(n, c)) {
    if (list.reduce((x, y) => x + y, 0) > 2 * c) continue
    if ((c === 14 ? [2, 7] : [3, 5]).some((p) => list.every((x) => x % p === 0))) continue
    const [free, cap] = [n, 3].map((k) => {
      const used = baseline(list, c, k).length,
        optimum = minimum(list, c, k)
      if (used !== firstFit(list, c, k).length || optimum !== partition(list, c, k).length)
        throw Error('Absolute cost check differs.')
      return { used, optimum }
    })
    out.total++
    out[cap.used > free.used ? 'moreBoxes' : cap.used < free.used ? 'fewerBoxes' : 'sameBoxes']++
    if (cap.optimum > free.optimum) out.raisedOptimum++
    if (cap.used === cap.optimum && free.used > free.optimum) {
      out.removedFailures++
      if (cap.used === free.used) out.removedAtSameCost++
    }
  }
  return out
}

// Calculate the operational outcome independently of a change in benchmark.
export function handlingCost(required) {
  const rows = [14, 15].map((capacity) => {
    const row = boxCost(7, capacity)
    let feasible = 0,
      feasibleExact = 0,
      reference = 0,
      rejected = 0,
      witness = null,
      cases = 0
    for (const list of ordered(7, capacity)) {
      if (
        list.reduce((x, y) => x + y, 0) > 2 * capacity ||
        list.every((x) => x % (capacity === 14 ? 2 : 3) === 0) ||
        list.every((x) => x % (capacity === 14 ? 7 : 5) === 0)
      )
        continue
      const free = firstFit(list, capacity, 7)
      const used = firstFit(list, capacity, required ? 3 : 7)
      const optimal = partition(list, capacity, required ? 3 : 7)
      if (
        used.length !== baseline(list, capacity, required ? 3 : 7).length ||
        optimal.length !== minimum(list, capacity, required ? 3 : 7)
      )
        throw Error('Placement mismatch')
      if (required && free.some((bin) => bin.length > 3)) rejected++
      reference += free.length
      feasible += used.length
      feasibleExact += optimal.length
      cases++
      if (!witness && free.length < firstFit(list, capacity, 3).length)
        witness = { list, free, capped: firstFit(list, capacity, 3) }
    }
    if (cases !== row.total) throw Error('Population mismatch')
    return { ...row, feasible, feasibleExact, reference, rejected, witness }
  })
  const totals = Object.fromEntries(
    Object.keys(rows[0])
      .filter((k) => !['n', 'capacity', 'witness'].includes(k))
      .map((k) => [k, rows[0][k] + rows[1][k]]),
  )
  return {
    rows,
    ...totals,
    required,
    selected: totals.feasibleExact < totals.feasible ? 'exact' : 'first fit',
    limit: required ? 3 : 7,
  }
}
