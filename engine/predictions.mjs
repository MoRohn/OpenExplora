// This module has no imports from the executor, evaluator or archive.
// Its input is the reviewed snapshots and the development observations only.
import { createHash } from 'node:crypto'
const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
export function contract(sources) {
  const head = sources[0]?.text.split('\n')[0].trim() || ''
  const m = /^Cadence ([3-6]) × ([1-9]|1[0-2])$/.exec(head)
  if (m) return { type: 'timing', n: +m[1], reads: +m[2], slots: +m[1] * +m[2] }
  if (head === 'Packing 6') return { type: 'packing', n: 6 }
  throw Error(
    'Use a discovery example. The first source must start with Cadence 3–6 × 1–12 or Packing 6.',
  )
}
export function role(src) {
  if (!src || src.kind === 'Prior computation') return null
  const t = src.text.toLowerCase()
  if (
    /\b(wheel|rotor|blade|spoke)\b/.test(t) &&
    /stationary|frozen|motionless|stands still/.test(t) &&
    /regular flashes|periodic illumination|strobe|synchroni[sz]ed/.test(t) &&
    !/random|irregular|never|does not|doesn’t/.test(t)
  )
    return 'timing'
  if (/^(site|plot),[^,\n]+,[^,\n]+\([^)]+\),(time|depth|condition)\r?\n/.test(t)) return 'packing'
  return null
}
export function matchSources(sources, type, mode, reversal) {
  const ranked = [],
    rejected = [],
    seen = new Set()
  for (const [i, s] of sources.entries()) {
    if (!i) continue
    const relation = role(s)
    const key = s.text.trim().toLowerCase().replace(/\s+/g, ' ')
    const reason =
      seen.has(key) ||
      s.locator === sources[0].locator ||
      !s.locator.trim() ||
      !sources[0].locator.trim()
        ? 'duplicate or ambiguous origin'
        : mode === 'off' || mode === 'wide'
          ? 'matching disabled'
          : relation !== type
            ? 'roles differ'
            : type === 'packing' && !reversal.includes(i)
              ? 'no verified reversal'
              : null
    seen.add(key)
    if (reason) rejected.push({ i, reason })
    else ranked.push(i)
  }
  // Rotate the proposed partner one position and revalidate it against the same rules.
  if (mode === 'shuffle' && ranked.length) {
    const shifted = (ranked[0] % (sources.length - 1)) + 1
    const candidate = sources[shifted]
    const compatible = shifted !== ranked[0] && role(candidate) === type && ranked.includes(shifted)
    rejected.push({
      i: ranked[0],
      instead: shifted,
      reason: compatible ? 'another compatible partner' : 'shuffled partner lacks required roles',
    })
    ranked.length = 0
    if (compatible) ranked.push(shifted)
  }
  return { ranked, rejected }
}
const context = (d, dev) => {
  const { type } = dev.design
  const timing = type === 'timing'
  const { ranked, rejected } = matchSources(
    d.sources,
    type,
    d.plan.match,
    dev.reversals.map((x) => x.i),
  )
  const i = ranked[0]
  const mapping = timing
    ? 'Repeated flashes sample the same wheel angle. A regular read can revisit the same event phase.'
    : d.sources[i]?.text.startsWith('Site,Canopy,Temperature (°C),Time')
      ? 'The street survey changes direction within time bands. Test whether a pooled failure comparison hides differences inside weight bands.'
      : 'The direction reverses inside the observed conditions. Check for hidden contrasts across weight bands.'
  const terms = timing
    ? ['aliasing', 'strobe', 'phase', 'wheel', 'periodic', 'sampling', 'drift']
    : ['first fit', 'heaviest', 'cardinality', 'limit', 'packing', 'stratif', 'matched', 'pooled']
  const prior = d.sources
    .map((s, i) => ({
      i,
      terms: terms.filter((t) => (s.label + ' ' + s.text).toLowerCase().includes(t)),
    }))
    .filter((x) => x.terms.length)
    .sort((a, b) => b.terms.length - a.terms.length)
  return {
    pair: i === undefined ? [] : [0, i],
    rejected,
    mapping:
      i === undefined ? 'No compatible distant observation. Use the direct comparison.' : mapping,
    assumption: timing
      ? 'The event moves by a constant integer number of slots each minute. Irregular arrivals can break phase locking.'
      : 'The training contrast persists across capacity scales. Integer rounding or a different list length can break it.',
    closest: timing
      ? 'Timing aliasing is known. This finite schedule is a calibration.'
      : 'The archive counts searches with any failure. Those percentages do not measure failures per list.',
    search: {
      corpus: 'Reviewed snapshots only',
      terms,
      prior,
      unavailable: 'No external literature, patent or citation coverage in the offline search.',
    },
  }
}
export function phase(offsets, d, reads) {
  const n = offsets.length
  return new Set(offsets.map((o, i) => (((o - i * d) % n) + n) % n)).size * reads
}
function timingPlan(dev) {
  const { n, reads, slots } = dev.design
  const fixed = Array(n).fill(0),
    sweep = fixed.map((_, i) => i)
  const tests = [fixed, sweep].map((offsets, i) => {
    const predicted = [-1, 1].map((d) => phase(offsets, d, reads))
    const ordinary = [-1, 1].map((d) => phase(fixed, d, reads))
    return {
      label: i ? 'Move one slot each minute' : 'Hold timing fixed',
      offsets,
      predicted,
      ordinary,
      artifact: [slots, slots],
      cost: 2 * slots,
      separation: predicted.filter((x, j) => x !== ordinary[j]).length,
    }
  })
  const selected = tests.toSorted((a, b) => b.separation - a.separation)[0]
  return {
    claim:
      'Moving the read offset one slot per minute will cover ' +
      selected.predicted.join(' and ') +
      ' of ' +
      slots +
      ' starts at drift −1 and +1 respectively.',
    mechanism:
      'A moving read can lock to an event at the same speed. Distinct relative phases determine coverage.',
    unit: 'detected starts at −1, +1 slots/min',
    tests,
    selected,
    rivals: ['Relative phase', 'Timing irrelevant', 'Count all hits'],
    control: 'Use zero drift as development data. Compare fixed timing at both new speeds.',
    defeat:
      'Either distinct-start count differs. Total hits alone cannot distinguish these schedules.',
    action:
      'If exact, optimize the minimum over all three drifts as development data. Otherwise stop and inspect the scoring rule.',
    check: 'Direct simulation against distinct relative phases. Verify total hits separately.',
    ceiling:
      n ** (n - 1) +
      ' schedules, first offset zero. One look at each drift pair and a separate irregular challenge.',
  }
}
const delta = (row) => row.tight - row.free
const direction = (n) => (n > 0 ? 'more' : n < 0 ? 'fewer' : 'equal')
function packingPlan(dev, matched) {
  const tests = []
  for (const [key, rows] of Object.entries(dev.groups)) {
    const { limit, band } = rows[0]
    if (!matched && band !== 'all') continue
    const sign = Math.sign(delta(rows[0]))
    let stable = rows.every((r) => r.total > 0 && Math.sign(delta(r)) === sign) && !!sign

    const base = rows.map((r) => dev.groups[limit + '/all'].find((b) => b.capacity === r.capacity))
    const gaps = rows.map((r, i) => {
      const other = base[i].total - r.total
      return sign * (delta(r) / r.total - (other ? (delta(base[i]) - delta(r)) / other : 0))
    })
    stable = stable && gaps.every((g) => g > 0)
    const lower = stable ? Math.min(...gaps) : 0
    const opposite = stable && base.every((b) => Math.sign(delta(b)) === -sign)
    const reach = rows.reduce((s, r) => s + r.total, 0)
    const separation = stable ? 1 + Number(opposite) : 0
    // Lower envelope × square root of coverage rewards repeatable, useful contrasts.
    const score = lower * Math.sqrt(reach) * separation
    tests.push({
      key,
      limit,
      band,
      label: 'Cap ' + limit + ' · ' + band,
      stable,
      reach,
      lower,
      separation,
      score,
      cost: 'three capacity blocks',
      predicted: stable ? direction(sign) : 'unsettled',
      ordinary: band === 'all' ? 'same training direction' : 'same rate change inside and outside',
      artifact: 'no change',
    })
  }
  tests.sort((a, b) => b.score - a.score)
  const selected = tests.find((t) => t.stable)
  if (!selected) return { tests, selected: null }
  const { limit, band, predicted } = selected
  return {
    tests,
    selected,
    claim:
      'At each of 13, 14 and 15 kg, a ' +
      limit +
      '-item cap will give ' +
      predicted +
      ' greedy failures than unrestricted packing on six-item lists' +
      (band === 'all'
        ? '.'
        : ' in the ' +
          band +
          ' group. The rate shift in that direction will exceed the shift outside the group.'),
    mechanism:
      'A slot limit changes which placements are feasible for both methods. Compare their gap on identical lists.',
    rivals: ['Training sign', 'Pooled training signs', 'Search-budget artifact'],
    unit: 'failure count direction vs unrestricted on identical lists',
    control:
      'Enumerate each descending positive integer multiset once. Exclude common scale factors. Recompute both optima.',
    defeat:
      'A tie, wrong sign or failure of any predicted rate contrast in one capacity block defeats the joint claim.',
    action:
      'If all signs persist, challenge the nearest list lengths. On failure retain the counterexample and inspect the first divergent block.',
    check:
      'Restricted-growth partitions against exact-cover DP with independent enumeration and placement.',
    ceiling:
      'Three disjoint capacity blocks, one selected contrast, one joint look. Lengths five and seven at 13 kg are exploratory.',
  }
}
export function forecastInput(r, at) {
  if (r.steps.length === 4) {
    const { nearby } = r.steps[3].artifact
    const { selected } = r.steps[1].artifact.protocol
    return { at, prior: r.steps[1].artifact.seal, selected, nearby }
  }
  return { at, sources: r.sources, question: r.question, plan: r.plan, dev: r.steps[0].artifact }
}
export function forecast(data) {
  const { at, dev, plan } = data
  if (new Date(at).toISOString() !== at) throw Error('Missing local commitment time')
  if (data.prior) {
    const evidence = data.nearby.find(
      (x) => x.actual !== 'equal' && !x.pass && x.actual !== data.selected.predicted && x.stronger,
    )
    if (!evidence) throw Error('No independent revision available.')
    const selected = {
      limit: data.selected.limit,
      band: data.selected.band,
      predicted: evidence.actual,
      n: evidence.n,
    }
    const protocol = {
      version: 'prediction/2',
      at,
      inputs: digest(data),
      selected,
      prior: data.prior,
      claim:
        'With ' +
        selected.n +
        ' items at 14 and 15 kg, the ' +
        selected.limit +
        '-item cap will produce ' +
        selected.predicted +
        ' failures in the ' +
        selected.band +
        ' group than unrestricted packing, with a stronger shift than outside.',
      defeat:
        'A tie, an opposite sign, or no stronger contrast in either block. Compare exact integer rates and stop after one look.',
      reason:
        'The six-item direction failed on a neighboring length at 13 kg. Changing the count changes the minimum number of boxes required by the item cap.',
      rivals: ['Six-item direction persists', 'No difference', 'Direction reverses'],
      control:
        'Retire the 13 kg length challenge to development. Keep the band fixed. Use paired lists, exact-cover DP and a second enumerator on both untouched blocks.',
    }
    return {
      id: 5,
      because: 4,
      observation: protocol.claim,
      next: 'Evaluate the changed length once, with no more revisions.',
      artifact: { protocol, seal: digest(protocol) },
      done: false,
    }
  }
  const link = context(data, dev)
  const timing = dev.design.type === 'timing'
  const direct = timing ? timingPlan(dev) : packingPlan(dev, plan.match === 'wide')
  const proposal = timing || !link.pair.length ? direct : packingPlan(dev, true)
  const contributes = !!link.pair.length && proposal.claim !== direct.claim
  const protocol = {
    version: 'prediction/1',
    at,
    inputs: digest(data),
    link,
    contribution: contributes
      ? 'The distant method changed the selected prediction within this search.'
      : 'Removing the distant source leaves the same prediction. No unique contribution.',
    direct: direct.claim || null,
    contributes,
    modelSuggestions: plan.suggestions || null,
    uncertainty: 'Integer counts over complete finite domains. No sampling inference.',
    family:
      'One frozen prediction. All other searches are exploratory. No statistical significance test.',
    ...proposal,
  }
  const done = !proposal.selected
  return {
    id: 2,
    because: 1,
    observation: proposal.claim || 'No stable contrast across development groups.',
    next: done
      ? 'Collect another capacity block.'
      : 'Freeze the local prediction before generating comparison outcomes.',
    artifact: { protocol, seal: digest(protocol) },
    done,
  }
}
