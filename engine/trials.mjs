import { multisets, firstFit, partition } from './packing.mjs'
import { ordered, baseline, minimum } from './check.mjs'
import { stratify } from './field.mjs'
import { contract, forecast, forecastInput, phase, role } from './predictions.mjs'
import { isDeepStrictEqual as equal } from 'node:util'

function insist(ok) {
  if (!ok) throw Error('Independent discovery checks disagree.')
}
function simulate(offsets, drift, reads, jitter = []) {
  const n = offsets.length,
    slots = n * reads
  let hits = 0,
    covered = 0,
    miss = null
  const counts = new Uint8Array(slots)
  for (let m = 0; m < n; m++) {
    const move = m * drift + (jitter[m] || 0)
    for (let t = offsets[m]; t < slots; t += n) {
      const start = (((t - move) % slots) + slots) % slots
      counts[start]++
    }
  }
  for (const [i, count] of counts.entries()) {
    hits += count
    if (count) covered++
    else miss ??= i
  }
  insist(hits === slots)
  return { covered, hits, miss }
}
function timings(offsets, reads, drifts = [-1, 0, 1], jitter = []) {
  const results = drifts.map((d) => simulate(offsets, d, reads, jitter))
  const scores = results.map((x) => x.covered)
  const relative = offsets.map((x, i) => x - (jitter[i] || 0))
  insist(drifts.every((d, i) => phase(relative, d, reads) === scores[i]))
  return { offsets, drifts, jitter, results, scores, worst: Math.min(...scores) }
}
function optimize({ n, reads }) {
  let best = null,
    ties = 0,
    count = 0
  const histogram = {}
  for (let code = 0; code < n ** (n - 1); code++) {
    const offsets = [0]
    for (let j = n - 2; j >= 0; j--) offsets.push(Math.floor(code / n ** j) % n)
    const trial = timings(offsets, reads)
    count++
    histogram[trial.worst] = (histogram[trial.worst] || 0) + 1
    if (!best || trial.worst > best.worst) {
      best = trial
      ties = 1
    } else if (trial.worst === best.worst) ties++
  }
  const sum = (n * (n - 1)) / 2
  const proof =
    sum % n === 0
      ? 'The finite enumeration establishes the maximum. The parity obstruction does not apply at this width.'
      : 'Perfect zero-drift coverage requires a permutation summing to ' +
        sum +
        '. Subtract the minute indices. The sum becomes zero. Wrapping adds multiples of ' +
        n +
        ', so the result cannot sum to ' +
        sum +
        ' as a perfect +1 permutation must. Each missing phase costs ' +
        reads +
        ' starts.'
  return { best, ties, count, histogram, proof }
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a)
const bands = ['all', '≤2 loads', '2–3 loads', '>3 loads', 'largest ≤½', 'largest >½']
// The checker uses integer inequalities independent of the search's bucket labels.
function inCheck(band, weights, c) {
  if (band === 'all') return true
  if (band === bands[4]) return weights.every((w) => w <= Math.floor(c / 2))
  if (band === bands[5]) return weights.some((w) => w > Math.floor(c / 2))
  let left = c * 2
  for (const w of weights) left -= w
  if (band === bands[1]) return left >= 0
  if (band === bands[2]) return left < 0 && left >= -c
  return left < -c
}
function belongs(band, list, c) {
  const sum = list.reduce((a, b) => a + b, 0)
  return (
    band === 'all' ||
    band === (sum <= 2 * c ? bands[1] : sum <= 3 * c ? bands[2] : bands[3]) ||
    band === (list[0] * 2 <= c ? bands[4] : bands[5])
  )
}
// Failure means a strict excess over the optimum with the SAME constraint.
function block(capacity, n, limits, filters, check = false) {
  const rows = []
  for (const limit of limits)
    for (const band of filters)
      rows.push({ limit, band, capacity, n, total: 0, free: 0, tight: 0, added: 0, removed: 0 })
  let scaled = 0,
    skipped = 0
  for (const list of check ? ordered(n, capacity) : multisets(n, capacity)) {
    let duplicate = false
    if (check) {
      for (let factor = 2; factor <= capacity; factor++) {
        if (capacity % factor === 0 && list.every((w) => w % factor === 0)) {
          duplicate = true
          break
        }
      }
    } else duplicate = list.reduce(gcd, capacity) !== 1
    if (duplicate) {
      scaled++
      continue
    }
    const incl = rows.filter((r) => (check ? inCheck : belongs)(r.band, list, capacity))
    if (!incl.length) {
      skipped++
      continue
    }
    function fails(k) {
      return check
        ? baseline(list, capacity, k).length > minimum(list, capacity, k)
        : firstFit(list, capacity, k).length > partition(list, capacity, k).length
    }
    const free = fails(n)
    for (const k of limits) {
      const tight = fails(k)
      for (const row of incl) {
        if (row.limit !== k) continue
        row.total++
        row.free += Number(free)
        row.tight += Number(tight)
        row.added += Number(tight && !free)
        row.removed += Number(!tight && free)
        // Both generators keep each list descending, but visit them in opposite order.
        if (tight !== free && (!row.witness || String(list) < String(row.witness)))
          row.witness = list
      }
    }
  }
  return { rows, scaled, skipped }
}
export function develop(r, design) {
  const reversals = []
  for (const [i, s] of r.sources.entries()) {
    if (!i || role(s) !== 'packing') continue
    const ids = s.text
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.split(',')[0])
    if (new Set(ids).size !== ids.length) continue
    const data = stratify({ sources: [s], steps: [{}] }, (a, b, c) => c)
    if (data.reversed)
      reversals.push({
        i,
        unit: data.unit,
        pooled: data.pooled.delta,
        within: data.matched.map((x) => x.delta),
      })
  }
  if (design.type === 'timing') {
    const { n, reads } = design
    return {
      design,
      reversals,
      zero: [Array(n).fill(0), Array.from({ length: n }, (_, i) => i)].map((x) =>
        timings(x, reads, [0]),
      ),
    }
  }
  const [, columns, ...lines] = r.sources[0].text.trim().split(/\r?\n/)
  if (
    columns !== 'capacityKg,limit,listsThroughSix,firstFailureSize,successfulSearchesOf100' ||
    lines.length > 12 ||
    lines.length < 3
  )
    throw Error('Use the packing experiment log with three or more complete development blocks.')
  const logs = lines.map((line) => {
    const a = line.split(',').map(Number)
    const [c, k, space, size, hits] = a
    let count = 1
    for (let j = 1; j <= 6; j++) count = (count * (c + j)) / j
    if (
      !/^\d+(,\d+){4}$/.test(line) ||
      c < 6 ||
      c > 12 ||
      ![3, 4, 5, 6, 10].includes(k) ||
      space !== count - 1 ||
      size !== 6 ||
      hits > 100
    )
      throw Error('Expected six-item failure logs at capacities 6–12 with valid counts.')
    return { capacity: c, limit: k, space, size, hits }
  })
  const capacities = [...new Set(logs.map((x) => x.capacity))].sort((a, b) => a - b)
  if (
    capacities.length < 3 ||
    capacities.length > 4 ||
    new Set(logs.map((x) => x.capacity + '/' + x.limit)).size !== logs.length
  )
    throw Error('Choose three or four distinct capacities without duplicate trials.')
  const groups = {},
    excluded = []
  for (const c of capacities) {
    const { rows, scaled } = block(c, 6, [2, 3, 4, 5], bands)
    excluded.push({ capacity: c, scaled })
    for (const row of rows) (groups[row.limit + '/' + row.band] ??= []).push(row)
  }
  return { design, logs, reversals, groups, excluded }
}
export function validate(selected, n, capacities) {
  const rows = []
  for (const c of capacities) {
    const split = selected.band !== 'all'
    const args = [c, n, [selected.limit], split ? [selected.band, 'all'] : ['all']]
    const a = block(...args),
      b = block(...args, true)
    insist(equal(a, b))
    const row = a.rows[0]
    const actual = row.tight > row.free ? 'more' : row.tight === row.free ? 'equal' : 'fewer'
    const all = a.rows.at(-1)
    const outside = {
      total: all.total - row.total,
      tight: all.tight - row.tight,
      free: all.free - row.free,
    }
    const delta = row.tight - row.free,
      other = outside.tight - outside.free
    const stronger = !split || Math.sign(delta) * (delta * outside.total - other * row.total) > 0
    rows.push({
      ...row,
      outside,
      scaled: a.scaled,
      skipped: a.skipped,
      actual,
      stronger,
      pass: actual === selected.predicted && stronger,
    })
  }
  return rows
}
function discoveryTiming(r, event, protocol, design) {
  const { n, reads, slots } = design
  const steps = r.steps
  if (steps.length === 2) {
    const results = protocol.tests.map((t) => timings(t.offsets, reads))
    const actual = results[1],
      outcomes = [actual.scores[0], actual.scores[2]]
    const verdicts = ['predicted', 'ordinary', 'artifact'].map((k) =>
      equal(protocol.selected[k], outcomes),
    )
    return event(
      'Moving the offset catches ' + outcomes.join(' and ') + ' starts at drift −1 and +1.',
      verdicts[0]
        ? 'Retire the three drifts to development. Search all schedules.'
        : 'The prediction failed. Check instrument assumptions before reuse.',
      { results, verdicts, status: verdicts[0] ? 'computationally verified' : 'contradicted' },
      !verdicts[0],
    )
  }
  if (steps.length === 3) {
    const search = optimize(design)
    return event(
      search.ties + ' schedules reach the best minimum of ' + search.best.worst + '.',
      'Try faster drift and one irregular event sequence.',
      search,
    )
  }
  const search = steps[3].artifact
  const jitter = Array.from({ length: n }, (_, i) => (i % 3 === 1 ? 1 : i % 3 === 2 ? -1 : 0))
  const extra = timings(search.best.offsets, reads, [-2, 2])
  const irregular = timings(search.best.offsets, reads, [-1, 0, 1], jitter)
  return event(
    'At least ' + search.best.worst + ' of ' + slots + ' starts detected.',
    'Only for the three tested constant drifts. Faster drift gives a minimum of ' +
      extra.worst +
      ' and the irregular example gives ' +
      irregular.worst +
      '.',
    {
      count: search.count,
      status: 'computationally verified',
      originality: 'known calibration',
      extra,
      irregular,
      next: 'Measure a real event trace before claiming better detection outside the simulation.',
    },
    true,
  )
}
export function investigation(r, event, at) {
  const i = r.steps.length
  if (!i) {
    const design = contract(r.sources)
    const dev = develop(r, design)
    return event(
      design.type === 'timing'
        ? 'At zero drift, fixed timing covers ' +
            dev.zero[0].worst +
            ' of ' +
            design.slots +
            ' starts.'
        : 'The log counts successful searches. Measure failures on the same lists before comparing rates.',
      'Rank discriminating tests using development evidence only.',
      dev,
    )
  }
  if (i === 1 || (i === 4 && r.steps[0].artifact.design.type === 'packing'))
    return forecast(forecastInput(r, at))
  const { protocol } = r.steps[1].artifact
  const design = r.steps[0].artifact.design
  if (design.type === 'timing') return discoveryTiming(r, event, protocol, design)
  const { selected } = protocol
  if (i === 2) {
    const rows = validate(selected, 6, [13, 14, 15])
    const pass = rows.every((x) => x.pass)
    return event(
      rows.filter((x) => x.pass).length + ' of 3 capacity blocks follow the frozen sign.',
      pass
        ? 'Challenge the nearest list lengths.'
        : 'Preserve the first failure. Check neighboring lengths without revising the claim.',
      { rows, pass, firstFailure: rows.find((x) => !x.pass) || null },
    )
  }
  const { rows, pass } = r.steps[2].artifact
  if (i === 5) {
    const revision = r.steps[4].artifact.protocol.selected
    const confirmation = validate(revision, revision.n, [14, 15])
    const confirmed = confirmation.every((x) => x.pass)
    const previous = r.steps[3]
    return event(
      previous.observation,
      previous.next,
      { ...previous.artifact, confirmation, confirmed },
      true,
    )
  }
  const nearby = [5, 7].flatMap((n) => validate(selected, n, [13]))
  const count = rows.reduce((s, x) => s + x.total, 0)
  const revise =
    r.plan.follow &&
    pass &&
    selected.band !== 'all' &&
    nearby.some(
      (x) => x.actual !== 'equal' && !x.pass && x.actual !== selected.predicted && x.stronger,
    )
  const status = pass ? 'computationally verified' : 'contradicted'
  const diff = rows.reduce((s, x) => s + x.tight - x.free, 0)
  return event(
    pass
      ? 'The ' +
          selected.limit +
          '-item cap produced ' +
          Math.abs(diff) +
          ' ' +
          selected.predicted +
          ' greedy failures.'
      : 'The predicted direction did not hold across all three capacities.',
    'Across ' +
      count.toLocaleString('en-US') +
      ' six-item lists (' +
      selected.band +
      '), at 13–15 kg. The same prediction held at ' +
      nearby.filter((x) => x.pass).length +
      ' of two neighboring lengths at 13 kg.',
    {
      count,
      status,
      originality: 'awaiting external review',
      nearby,
      next: 'Check an untouched capacity and a different distribution of orders. These counts weight each unique multiset equally.',
    },
    !revise,
  )
}
