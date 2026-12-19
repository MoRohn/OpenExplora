import { contract, forecast, matchSources } from './predictions.mjs'
import { develop, validate } from './trials.mjs'

// Test a procedure for choosing comparisons. Only the original source may be reused.
// Neither the forecast nor observed confirmation counts enter the next planner.
export function qualifyMethod(r) {
  const p = r.steps[1]?.artifact.protocol
  if (
    r.status !== 'complete' ||
    r.plan.method !== 'discovery' ||
    !p?.contributes ||
    !r.steps[2]?.artifact.pass ||
    !p.link.pair.length
  )
    throw Error('No supported, additional method to qualify.')
  const i = p.link.pair[1],
    source = r.sources[i]
  const design = contract(r.sources)
  const train = r.steps[0].artifact.logs.map((x) => x.capacity)
  if (design.type !== 'packing' || train.some((c) => c >= 10))
    throw Error('Qualification requires 10–12 kg to be outside development.')
  const sources = [r.sources[0], source]
  const dev = develop({ sources }, design)
  const trial = (match) =>
    forecast({ at: p.at, sources, dev, plan: { match }, question: r.question }).artifact.protocol
      .selected
  const direct = trial('off'),
    selected = trial('full')
  const cells = validate(selected, 6, [10, 11, 12])
  // A pooled decision makes no subgroup prediction. Score only the transfer task.
  const decision = (test, row) => test.band !== 'all' && test.key === selected.key && row.pass
  const cases = cells.map((row) => ({
    capacity: row.capacity,
    direct: decision(direct, row),
    trial: decision(selected, row),
    row,
  }))
  const near = [
    { ...source, locator: sources[0].locator },
    { ...source, text: source.text.split('\n').slice(0, 3).join('\n') },
  ]
  const negatives = near.map((s) => {
    const items = [sources[0], s]
    const check = develop({ sources: items }, design)
    return matchSources(
      items,
      'packing',
      'full',
      check.reversals.map((x) => x.i),
    ).ranked.length
  })
  return {
    i,
    version: 'stratify-load/1',
    method: 'Compare greedy errors inside and outside the same weight band.',
    limit:
      'Only six-item experiments. Check neighboring lengths separately. Skip missing groups and shared origins.',
    cheapest: 'Pair the two placement rules on the smallest unused capacity first.',
    cases,
    negatives,
    accepted:
      cases.every((x) => x.trial) && cases.some((x) => !x.direct) && negatives.every((n) => !n),
  }
}
