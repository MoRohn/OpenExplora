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
