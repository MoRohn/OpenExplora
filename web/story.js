// One representation for the live reading order, print and portable exhibits.
// Pure projection: never persist hand-edited numbers or generated claims.
import { samples } from './plans.js'
const fmt = (n) => String(+n.toFixed(2))
const names = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
const number = (n) => names[n] ?? String(n)
const boxes = (n) => number(n) + (n === 1 ? ' box' : ' boxes')
const sum = (a) => a.reduce((x, y) => x + y, 0)
function requireRef(ok) {
  if (!ok) throw Error('Evidence incomplete. Verify the record before exporting.')
}
function project(r) {
  const last = r.steps.at(-1)
  if (!last?.done || r.status !== 'complete') return null
  const p = r.plan,
    first = r.steps[0].artifact
  const result = {
    version: 'exploration/1',
    id: r.id,
    question: r.question,
    visibility: r.visibility,
    rights:
      r.visibility === 'public'
        ? 'Public extract · reuse terms depend on the source'
        : 'Private snapshot · check rights before sharing',
    type: 'review',
    title: last.observation,
    lead: last.next,
    caption: '',
    turn: last.observation,
    action: last.next,
    exhibits: [],
    cues: [],
  }
  function exhibit(id, name, kind, location, body, scope) {
    result.exhibits.push({ id, claim: 'finding-' + id, name, kind, location, body, scope })
  }

  if (p.observations === 'series/1') {
    result.label = 'Deep research · measured comparison'
    result.lead = last.observation
    result.turn = last.artifact.evidence.join(' · ')
    for (const [i, s] of r.sources.entries())
      exhibit(
        'input-' + i,
        s.label,
        s.kind,
        s.locator,
        s.text,
        'Saved observations. Replay recomputes the comparison, not the authenticity of the publisher.',
      )
  } else if (p.method === 'classifier') {
    const a = last.artifact
    result.type = 'classifier'
    result.label = 'Nearest neighbor · separate test samples'
    result.lead =
      'Each rule checked ' +
      a.comparisons.toLocaleString('en-US') +
      ' training and test pairs. We used raw feature values. The earliest row wins an exact tie.'
    result.caption =
      'First two features versus all ' +
      a.features.length +
      ' features. Rows refer to the training file including its header.'
    result.decision = {
      problem: r.problem,
      revision: 1,
      artifact: { type: 'Independent scoring needed', ...a },
      comparison: [
        ['Training rows', String(first.train)],
        ['Test samples', String(a.count)],
        ['Identical predictions', String(a.count - a.changed)],
      ],
      limitation:
        'Agreement does not measure accuracy. Hidden labels are needed to count errors. Feature units can affect raw distances.',
    }
    for (const source of r.sources)
      exhibit(
        source.text.startsWith('Class,') ? 'train' : 'test',
        source.label,
        source.kind,
        source.locator,
        source.text,
        'Unscaled values in original row order',
      )
    return result
  }
  if (p.method === 'coverage') {
    const a = last.artifact
    result.type = 'coverage'
    result.label =
      (a.study ? 'Seoul · ' : '') +
      a.from +
      ' – ' +
      a.to +
      ' · ' +
      { all: 'All hours', morning: '07–09', evening: '17–19' }[p.window]
    result.lead =
      'The full count ' +
      a.change +
      '. ' +
      (a.valid
        ? (a.reversal ? 'The direction reversed' : 'The direction did not reverse') +
          ' when we compared the ' +
          a.count +
          ' hours open in both weeks.'
        : a.unknown
          ? 'An unknown operating flag leaves the match unresolved.'
          : 'No comparable hours remain.')
    if (a.valid)
      result.lead +=
        ' ' +
        (a.stable === 7
          ? 'The direction held after dropping any one weekday.'
          : 'The direction held in ' + a.stable + ' of 7 checks that dropped one weekday.')
    result.caption =
      'Week one and week two · ' +
      a.count +
      ' of ' +
      a.eligible +
      ' pairs included. Both charts use the same scale.'
    result.turn = a.valid
      ? a.stable + ' of 7 checks kept the direction after leaving out a weekday.'
      : 'The paired totals are provisional.'
    result.decision = {
      problem: r.problem,
      revision: r.series?.number || 1,
      comparison: [
        ['All selected hours', a.raw.join(' → ')],
        ['Matched hours', a.paired.join(' → ')],
      ],
      artifact: { type: 'Next question', ...a },
      limitation:
        'These counts cannot distinguish individual people or establish why activity changed.',
    }
    if (a.city) {
      const { profile, growth } = a.city
      const [wd, we] = profile.groups
      const pct = (x) => (100 * x).toFixed(1) + '%'
      const pairs = (k) => pct(wd[k]) + ' on weekdays and ' + pct(we[k]) + ' on weekends'
      result.weekly =
        { all: 'All day', morning: '7–9 am', evening: '5–7 pm' }[p.window] + ' · ' + result.lead
      result.label = (a.study ? 'Seoul' : 'Local amendment') + ' · ' + a.from + ' – ' + a.to
      result.lead = profile.pattern
        ? 'the share of rentals from 7 to 9:59 am was ' +
          pairs('morning') +
          '. From 1 to 6:59 pm it was ' +
          pairs('afternoon') +
          '.'
        : 'both groups need recorded rides on fully open days to compare timing.'
      result.caption =
        'Share of each group’s rentals by hour · ' +
        wd.days +
        ' weekdays and ' +
        we.days +
        ' weekend days. Seoul local time.'
      result.turn = profile.pattern
        ? 'Both comparisons kept their direction in ' +
          profile.stable +
          ' of ' +
          profile.checks.length +
          ' tests that removed one date.'
        : 'No supported timing comparison.'
      result.decision.limitation =
        'Timing can suggest a commute or a day out. The log cannot identify trip purpose or show whether cycling replaced driving.'
      const { early, later } = p.city
      result.growth =
        'Seoul expanded its public bike network from ' +
        early.stations +
        ' stations in ' +
        early.year +
        ' to about ' +
        later.stationsApprox.toLocaleString('en-US') +
        ' in ' +
        later.stationYear +
        '. Annual rentals grew from ' +
        (early.rides / 1e6).toFixed(2) +
        ' million in ' +
        early.year +
        ' to about ' +
        (later.ridesApprox / 1e6).toFixed(2) +
        ' million in ' +
        later.rideYear +
        ', roughly ' +
        growth.rides.toFixed(1) +
        ' times as many.'
      result.lead =
        'Seoul recorded about ' +
        growth.rides.toFixed(1) +
        ' times as many bike-share rentals in 2024 as in 2016. In this sample, ' +
        result.lead
      result.decision.comparison.unshift(
        ['City reports', result.growth],
        ['Daily pattern', result.turn],
      )
      exhibit(
        'city-reports',
        'Seoul’s public bike network',
        'Published figures',
        p.city.publisher,
        JSON.stringify(p.city, null, 2),
        'Station counts and annual rentals have different end dates. The later figures are approximate.',
      )
    }
    r.sources.forEach((x, i) =>
      exhibit(
        'hours-' + i,
        x.label,
        x.kind,
        x.locator,
        x.text,
        i ? 'Earlier comparison, used only for a prediction' : 'Observed hourly counts',
      ),
    )
    return result
  }
  if (p.method === 'register') {
    const a = last.artifact
    result.type = 'register'
    result.label = 'Register ' + a.scope + ' · ' + a.at
    result.lead =
      a.reason ||
      'Applied the governing rule to both periods. ' +
        a.flagged.length +
        ' provisional readings were checked.'
    result.caption = 'Saved evidence only. Inspect the Library comparison for later changes.'
    result.turn = a.needed
    result.decision = {
      problem: r.problem,
      revision: 1,
      comparison: a.alternatives.map((v) => [
        v.include ? 'Include provisional' : 'Discard provisional',
        v.title + ' · ' + v.groups.map((g) => g.sum + ' / ' + g.count).join(' and '),
      ]),
      artifact: { type: 'register comparison', ...a },
      limitation:
        'The recorded periods and rules define this comparison. A later amendment can change it.',
    }
    for (const [i, x] of r.sources.entries())
      exhibit(
        'register-' + i,
        x.label,
        first.entries[i].role,
        x.locator,
        x.text,
        a.superseded.includes(i)
          ? 'Superseded'
          : a.active.includes(i)
            ? 'Applicable rule'
            : a.measurements.includes(i)
              ? 'Recorded measurements'
              : 'Outside the effective interval',
      )
    return result
  }
  if (p.method === 'inquiry') {
    const a = last.artifact
    const metric =
      a.kind === 'designs'
        ? 'performance gain across resource limits'
        : 'share of ' + a.goal + ' recovered'
    const pct = (v) => fmt(v * 100) + '%'
    const trial = a.all[a.rule],
      base = a.all[a.baseline]
    result.type = 'inquiry'
    result.label =
      { signals: 'Signal search', designs: 'Design trade-offs', papers: 'Evidence search' }[
        a.kind
      ] + (a.closed ? ' · replay' : ' · open review')
    result.caption = a.closed
      ? 'Average ' + metric + ' after each check. Higher is better.'
      : 'Only the ' + a.known + ' recorded reviews were used. Missing labels earn no credit.'
    result.lead = a.closed
      ? a.name +
        ' averaged ' +
        pct(trial.reward) +
        ' against ' +
        pct(base.reward) +
        ' for ' +
        a.control +
        '. ' +
        (trial.reward > base.reward
          ? 'The trial recovered more, earlier.'
          : trial.reward < base.reward
            ? 'The simpler approach did better.'
            : 'The two scores tied.')
      : 'The trial uses ' +
        a.name +
        '. ' +
        a.control +
        ' would start with ' +
        a.rows[a.controlFirst].id +
        '.'
    result.turn = a.closed
      ? a.missed.length
        ? 'The trial missed ' + a.missed.length + ' of the ' + a.goal + '.'
        : 'The trial missed none of the recorded ' + a.goal + '.'
      : 'A review is still needed for ' + (a.total - a.known) + ' of ' + a.total + ' entries.'
    result.decision = {
      problem: r.problem,
      revision: 1,
      comparison: a.closed
        ? a.all.map((t) => [
            t.name,
            pct(t.reward) + ' on average · ' + pct(t.curve.at(-1)) + ' at the end',
          ])
        : [
            [a.name, a.rows[a.first].id],
            [a.control, a.rows[a.controlFirst].id],
          ],
      artifact: { type: 'inspection trial', ...a },
      limitation:
        (a.kind === 'designs'
          ? 'A design qualifies if no other measured option improves cost or performance without worsening the other. Different test conditions can explain the gap. '
          : a.kind === 'papers'
            ? 'A passage can be relevant without proving the claim. '
            : 'The reviews define what counts as a hit. ') +
        'This experimental ranking applies to the supplied records. Check it independently.',
    }
    exhibit(
      'trial',
      'Inspection order',
      'Locked trial',
      a.name,
      a.path.map((v) => a.rows[v.i].id).join(' → '),
      result.caption,
    )
    for (const [i, v] of a.rows.entries()) {
      const label = a.answers[i] ?? '?'
      exhibit(
        'review-' + i,
        v.id,
        v.title || a.head[0],
        r.sources[v.source].label + ' · line ' + v.line,
        v.text || v.x.map((n, j) => a.head[j + 1] + ' = ' + n).join(' · '),
        a.head.at(-1) + ' = ' + label,
      )
    }
    return result
  }
  if (p.method === 'outlook') {
    const a = last.artifact
    const n = (x) => String(Number(x.toPrecision(4)))
    const stamp = (t) => (a.step === 6 ? 'Hour ' : 'Year ') + t
    const worst = a.rows.reduce((x, y) => (x.error - x.baseError > y.error - y.baseError ? x : y))
    result.type = 'outlook'
    result.label = 'Forecast check · ' + a.unit
    result.lead =
      'Across ' +
      a.count +
      ' forecasts, the value specialist came closer ' +
      a.wins +
      ' times, fell behind ' +
      a.losses +
      ' times and tied ' +
      (a.count - a.wins - a.losses) +
      ' times. ' +
      (a.brier < a.frequency
        ? 'The direction specialist improved on the historical rate of increases.'
        : a.brier === a.frequency
          ? 'Direction scores tied.'
          : 'The historical rate of increases had a better direction score.')
    result.caption =
      stamp(a.next.at) +
      ' · unverified estimate ' +
      n(a.next.value) +
      ' · ' +
      n(100 * a.next.increase) +
      '% chance of an increase.'
    result.turn =
      stamp(worst.at) +
      ' · ' +
      worst.method +
      ' predicted ' +
      n(worst.value) +
      '. The previous reading was ' +
      n(worst.carry) +
      ' and the actual value was ' +
      n(worst.actual) +
      '.'
    result.action =
      'Record ' +
      stamp(a.next.at).toLowerCase() +
      ' in the same units. Test the new forecast against ' +
      n(a.next.carry) +
      ' before changing practice.'
    result.decision = {
      problem: r.problem,
      revision: 1,
      comparison: [
        ['Value specialist · mean absolute error', n(a.mae)],
        ['Last reading · mean absolute error', n(a.baseline)],
        ['Direction specialist · Brier score', n(a.brier)],
        ['Trailing frequency · Brier score', n(a.frequency)],
      ],
      artifact: { type: 'rolling forecast', ...a },
      limitation:
        'Adjacent tests share observations. Estimates can exceed physical bounds. The annual model lost to simple rules on several indicators. Small samples and retrospective revisions can mislead.',
    }
    exhibit(
      'forecast',
      'First forecast',
      'Ten prior readings',
      r.sources[0].locator,
      first.history.join(', ') + ' → ' + n(first.value) + ' using ' + first.method + '.',
      'Weights ' + a.checkpoint,
    )
    for (const [i, x] of a.rows.entries())
      exhibit(
        'point-' + i,
        stamp(x.at),
        'One step ahead',
        r.sources[0].label + ' · row ' + (12 + i),
        x.method +
          ' predicted ' +
          n(x.value) +
          ' against ' +
          n(x.actual) +
          '. Chance of increase ' +
          n(100 * x.increase) +
          '%.',
        'Carrying forward ' + n(x.carry) + ' gave an error of ' + n(x.baseError) + '.',
      )
    return result
  }
  if (p.method === 'figure') {
    const a = last.artifact
    result.type = 'figure'
    result.label =
      'Visual evidence · ' +
      (p.policy ? (p.policy.base ? 'Glimmer + pixel check' : 'Model + pixel check') : 'Pixel check')
    result.plane = r.sources[0].text
    result.lead = p.policy
      ? (p.policy.helper
          ? 'Glimmer first chose ' +
            { A: 'left', B: 'right', C: 'to request more evidence' }[p.policy.first] +
            '. ' +
            (p.policy.first === p.policy.helper
              ? 'The plot helper agreed. '
              : 'The plot helper flagged a disagreement. Glimmer reviewed the crop again. ')
          : '') +
        'The model proposed ' +
        { A: 'left', B: 'right', C: 'request more evidence' }[a.proposal] +
        '. ' +
        (a.correct ? 'The scan agrees.' : 'The scan overturned the proposal.')
      : 'Checked both regions using luminance below 96 on a 0–255 scale.'
    result.caption =
      'Top row · ' +
      a.rows.map((x, i) => (i ? 'right ' : 'left ') + (x ?? 'missing')).join(' / ') +
      '. Row zero is the top.'
    result.turn = result.caption
    exhibit(
      'region',
      'Source region',
      '128 × 128 luminance',
      r.sources[0].locator,
      result.caption + ' Dark pixels · ' + a.areas.join(' / '),
      r.sources[0].sha256,
    )
    result.decision = {
      problem: r.problem,
      comparison: [],
      limitation:
        'This measures vertical position only. Crops must exclude labels, grids and unrelated marks.',
      artifact: { type: 'visual check', ...a },
      revision: 1,
    }
    return result
  }
  if (p.method === 'procedure') {
    const a = last.artifact.result
    const program = first.compiled
    result.type = 'procedure'
    result.label = program ? 'Experimental · ' + program.level : 'Evidence needed'
    result.title = a.title
    result.lead = a.lead
    result.turn = a.details
    if (r.series) result.label = 'Revision ' + r.series.number + ' · ' + result.label
    result.caption = a.check
    result.action = a.action
    result.decision = {
      problem: r.problem,
      limitation: a.limitation,
      comparison: a.comparison,
      artifact: a,
      revision: r.series?.number || 1,
    }
    if (program)
      exhibit(
        'program',
        'Compiled procedure',
        'Bounded operations',
        first.frozen,
        JSON.stringify(program, null, 2),
        a.check,
      )
    exhibit(
      'reason',
      'What decided it',
      'Observation',
      last.id + ' · ' + a.type,
      a.details,
      a.check,
    )
    r.sources.forEach((s, i) =>
      exhibit('input-' + i, s.label, s.kind, s.locator, s.text, 'Reviewed extract · ' + s.sha256),
    )
    return result
  }
  if (p.method === 'handling') {
    result.type = 'handling'
    result.label = 'Engineering · packing simulation'
    return result
  }
  if (p.method === 'discovery') {
    const { protocol, seal } = r.steps[1].artifact
    const timing = first.design.type === 'timing'
    const end = last.artifact
    const primary = r.steps[2]?.artifact
    const solved = !!primary && !!end.status
    result.type = 'discovery'
    if (r.repeatStudy)
      result.repeat =
        'This design family has been seen or imported. Treat the results as a reproducibility check.'
    result.label =
      (timing ? 'Simulation' : 'Packing experiment') + ' · ' + (end.status || 'unresolved')
    result.protocol = protocol
    result.seal = seal
    result.originality = end.originality || 'unresolved'
    result.passed = primary?.pass === true
    result.timing = timing
    result.action = end.next || last.next
    result.turn = protocol.contribution
    const reversal = first.reversals.find((x) => x.i === protocol.link.pair[1])
    if (reversal) {
      result.matchedObservation =
        'The first group differed from the second by ' +
        fmt(reversal.pooled) +
        ' overall, but by ' +
        reversal.within.map(fmt).join(' and ') +
        ' within the recorded conditions (' +
        reversal.unit +
        ').'
      result.turn +=
        ' A direct search with the same weight bands can recover the prediction. The analogy suggests a test but does not establish the result.'
    }
    result.sources = protocol.link.pair.length ? protocol.link.pair : [0]
    for (const i of result.sources) {
      const src = r.sources[i]
      exhibit(
        'source-' + i,
        src.label,
        src.kind,
        src.locator,
        src.text,
        'Reviewed source · SHA-256 ' + src.sha256,
      )
    }
    for (const step of r.steps) {
      exhibit(
        'step-' + step.id,
        'Step ' + step.id + ' · ' + step.observation,
        step.artifact.protocol ? 'Local commitment' : 'Calculation',
        step.artifact.protocol?.at || r.evaluator,
        JSON.stringify(step.artifact, null, 2),
        step.next,
      )
    }
    if (!solved) return result
    if (timing) {
      const search = r.steps[3]?.artifact
      if (!search) return result
      result.schedules = [...primary.results, search.best]
      result.slots = first.design.slots
      result.caption =
        search.ties +
        ' of ' +
        search.count.toLocaleString('en-US') +
        ' schedules tie for the best minimum. Each row uses ' +
        first.design.reads +
        ' readings per minute.'
      result.boundary = search.proof
      result.summary =
        'The winning offsets are ' +
        search.best.offsets.join(', ') +
        '. All schedules produce ' +
        result.slots +
        ' total hits. Only the number of distinct starts changes.'
      result.tests = [end.extra, end.irregular]
    } else {
      result.rows = primary.rows
      result.nearby = end.nearby
      result.confirmation = end.confirmation || []
      result.revision = r.steps[4]?.artifact.protocol || null
      const aggregate = (rows) =>
        Object.fromEntries(['total', 'free', 'tight'].map((k) => [k, sum(rows.map((x) => x[k]))]))
      const main = aggregate(primary.rows),
        follow = aggregate(result.confirmation)
      const format = (t) => t.toLocaleString('en-US')
      const cap = protocol.selected.limit
      result.caption =
        'Greedy failures against the exact minimum under each rule. Every pair uses the same lists. Common scale factors excluded.'
      result.summary =
        'At 13–15 kg, ' +
        format(main.free) +
        ' of ' +
        format(main.total) +
        ' six-item lists missed the optimum without the item cap, compared with ' +
        format(main.tight) +
        ' under the cap.'
      result.boundary = end.nearby
        .map(
          (x) =>
            'At 13 kg with ' +
            x.n +
            ' items, failures went from ' +
            x.free +
            ' to ' +
            x.tight +
            ' across ' +
            format(x.total) +
            ' lists.',
        )
        .join(' ')
      if (result.revision) {
        const other = aggregate(result.confirmation.map((x) => x.outside))
        result.followNote =
          'At 14–15 kg with ' +
          result.revision.selected.n +
          ' items, failures went from ' +
          follow.free +
          ' to ' +
          follow.tight +
          ' across ' +
          format(follow.total) +
          ' lists in the group. Outside it, failures went from ' +
          format(other.free) +
          ' to ' +
          format(other.tight) +
          ' across ' +
          format(other.total) +
          ' lists.'
        if (end.confirmed) {
          result.title = 'One more item reversed the effect of the cap.'
          const change =
            protocol.selected.predicted === 'more'
              ? 'more often for six items and less often for seven'
              : 'less often for six items and more often for seven'
          const scope =
            protocol.selected.band === '≤2 loads'
              ? 'total weight at most twice the box capacity'
              : 'the ' + protocol.selected.band + ' group'
          result.lead =
            'With a limit of ' +
            cap +
            ' items per box, greedy packing missed the optimum ' +
            change +
            '. This holds for ' +
            scope +
            ' at 14 and 15 kg.'
          if (
            result.revision.selected.n === 7 &&
            protocol.selected.band === '≤2 loads' &&
            cap === 3
          ) {
            result.lead +=
              ' Seven items now require at least three boxes. A smaller gap can simply mean the optimum rose.'
          }
          if (result.revision.selected.n !== 7) {
            result.title = last.observation
            result.lead = last.next
          }
        }
        result.revisionPassed = end.confirmed
      }
    }
    return result
  }
  if (p.method === 'research') {
    const trace = r.steps[1].artifact.trace,
      a = last.artifact.result
    const source = (i) => 'source-' + i
    const route = trace.route
    result.type = 'research'
    result.synthetic = r.sources.some(
      (x) => x.locator.startsWith('Synthetic archive') || x.kind === 'Fixture transcript',
    )
    result.label =
      'Deep research · ' +
      (result.synthetic ? 'example · ' : '') +
      (a.status === 'supported'
        ? 'daily records'
        : a.status === 'conflict'
          ? 'conflicting records'
          : 'open question')
    result.title = a.title || 'The evidence cannot settle this yet.'
    result.lead = a.reason
    result.action = last.next
    result.analysis = a
    result.route = route
    result.lineage = trace.selected.map((i) => {
      const src = r.sources[i]
      exhibit(
        source(i),
        src.label,
        src.kind,
        src.locator,
        src.text,
        'Snapshot SHA-256 · ' + src.sha256,
      )
      return {
        id: source(i),
        name: src.label,
        locator: src.locator,
        kind: src.kind,
        date: src.locator.match(/\d{4}-\d{2}-\d{2}/)?.[0] || null,
        excerpt: src.text.slice(0, 280),
      }
    })
    const clip = trace.reports.find((i) => /transcript/i.test(r.sources[i].kind))
    if (clip !== undefined) {
      result.quote = r.sources[clip].text.slice(0, 260)
      result.time = r.sources[clip].locator
      result.quoteId = source(clip)
    }
    result.turn = route
      ? 'The site log identifies ' +
        route.meter +
        '. Its register points to ' +
        route.dataset +
        '. ' +
        (trace.crosswalk ? 'A coverage reference leads to ' + trace.crosswalk.code + '. ' : '') +
        trace.quality.length +
        ' coverage records apply to this search.'
      : 'The search found ' +
        trace.ranked.length +
        ' leads. A lead alone cannot support a measurement.'
    result.trail = r.steps.map((step) => ({
      step: step.id,
      gap: step.artifact.gap,
      prediction: step.artifact.prediction,
      observation: step.observation,
    }))
    result.family =
      trace.reports.length > 1
        ? trace.reports.length +
          ' reports trace to ' +
          trace.families.length +
          (trace.families.length === 1 ? ' apparent origin.' : ' apparent origins.')
        : ''
    if (a.current) {
      const src = r.sources[route.table],
        lines = src.text.trim().split(/\r?\n/)
      const [left, right] = a.current.groups
      result.caption =
        left.mean +
        ' → ' +
        right.mean +
        ' ' +
        a.unit +
        ' per observed day. ' +
        left.n +
        ' of ' +
        left.total +
        ' days compared with ' +
        right.n +
        ' of ' +
        right.total +
        '.'
      for (const row of a.covered) {
        const reason = row.excluded
          ? 'Missing by ' +
            row.basis.map((i) => r.sources[i].label).join(', ') +
            '. Omitted from the mean.'
          : row.value === 0
            ? 'Recorded zero retained under the applicable coverage rule.'
            : 'Included in the observed-day mean.'
        exhibit(
          'reading-' + row.line,
          row.window + ' · day ' + row.id,
          'Daily record',
          src.locator + ' · line ' + row.line,
          lines[0] +
            '\n' +
            lines[row.line - 1] +
            (row.basis.length ? '\n' + row.basis.map((i) => r.sources[i].text).join('\n') : ''),
          reason,
        )
      }
      for (const name of ['calendar', 'current']) {
        const measure = a[name]
        const rows = measure.groups.map(
          (g) =>
            g.window +
            ' · (' +
            a.covered
              .filter((x) => x.window === g.window && (name === 'calendar' || !x.excluded))
              .map((x) => x.value)
              .join(' + ') +
            ') ÷ ' +
            g.n +
            ' = ' +
            g.mean +
            ' ' +
            a.unit +
            ' per day',
        )
        const [x, y] = measure.groups
        exhibit(
          name,
          name === 'current' ? 'Observed days' : 'All recorded marks',
          'Calculation',
          src.label + ' · ' + route.dataset,
          rows.join('\n') +
            '\n100 × ((' +
            y.sum +
            ' ÷ ' +
            y.n +
            ') / (' +
            x.sum +
            ' ÷ ' +
            x.n +
            ') − 1) = ' +
            measure.percent +
            '%',
          name === 'calendar' && a.missed.length
            ? 'This calculation includes missing codes as zeros.'
            : a.cause,
        )
      }
    }
    return result
  }
  if (p.method === 'transit' && last.artifact.flux) {
    const a = last.artifact
    result.type = 'transit'
    result.label =
      'Photometry · ' + (r.sources[0].label.includes('synthetic') ? 'synthetic data' : 'comparison')
    result.title = !a.confirmed
      ? 'The predicted dips did not repeat.'
      : a.shared.length
        ? 'Two stars dim on the same nights.'
        : 'The dips repeat in the target alone.'
    result.lead =
      last.observation +
      ' ' +
      (a.shared.length
        ? 'Shared timing weakens the case for an isolated transit. A detector effect is still possible.'
        : 'Timing alone cannot establish the cause.')
    result.turn =
      'The early readings suggested a ' +
      a.period +
      '-day cycle. It predicted dips on ' +
      a.predictions.join(' and ') +
      '.'
    result.flux = a.flux
    result.cut = a.cut
    result.caption =
      'Normalized brightness by day. The last ' +
      (a.flux.length - a.cut) +
      ' days were reserved before fitting the interval. Select a night for both readings.'
    exhibit(
      'forecast',
      'Frozen prediction',
      'Exact timing check',
      'Observation 2',
      result.turn,
      'A strict threshold of 99% and perfect cadence are simplifying assumptions.',
    )
    for (const f of a.flux)
      exhibit(
        'night-' + f.day,
        'Night ' + f.day,
        'Photometry',
        r.sources[0].label + ' · row ' + f.row,
        'Target ' + f.target + '% · comparison ' + f.control + '%',
        f.day > a.cut ? 'Reserved observation' : 'Development observation',
      )
  } else if (p.method === 'matched' && last.artifact.groups) {
    const a = last.artifact
    result.type = 'matched'
    result.label =
      'Matched comparison' + (r.sources[0].label.includes('synthetic') ? ' · synthetic data' : '')
    result.title = a.reversed
      ? 'The pattern flips in every subgroup.'
      : 'The pattern does not reverse consistently.'
    result.lead =
      'The pooled average puts ' +
      a.groups[0] +
      ' ' +
      (a.pooled.delta === 0
        ? 'level with '
        : fmt(Math.abs(a.pooled.delta)) + (a.pooled.delta > 0 ? ' above ' : ' below ')) +
      a.groups[1] +
      ' for ' +
      a.unit +
      '. ' +
      (a.reversed
        ? 'Uneven sampling masks the opposite result within each condition.'
        : 'Check the group sizes before drawing a conclusion.')
    result.comparisons = [a.pooled, ...a.matched]
    result.groups = a.groups
    result.unit = a.unit
    result.caption = 'Means by group. Select a comparison for the source rows and sample sizes.'
    result.turn =
      a.matched
        .map((m) => m.name + ' · ' + a.groups[0] + ' minus ' + a.groups[1] + ' = ' + fmt(m.delta))
        .join('. ') + '. The data cannot establish cause.'
    const lines = r.sources[0].text.trim().split('\n')
    result.comparisons.forEach((v, i) =>
      exhibit(
        'match-' + i,
        v.name,
        'Group means',
        r.sources[0].label,
        lines[0] +
          '\n' +
          v.stats
            .map(
              (x) =>
                x.rows.map((n) => lines[n - 1]).join('\n') +
                '\nMean = ' +
                fmt(x.mean) +
                ' (n = ' +
                x.rows.length +
                ')',
            )
            .join('\n\n'),
        'Difference = ' + fmt(v.delta) + ' in ' + a.unit,
      ),
    )
  } else if (p.method === 'packing') {
    const levels = r.steps.slice(0, -1),
      level = levels.at(-1).artifact,
      w = level.witness
    const totals = last.artifact.totals
    requireRef(
      totals?.length === levels.length &&
        levels.every(
          (s, i) =>
            s.artifact.cases === totals[i].cases && s.artifact.failures.length === totals[i].hits,
        ),
    )
    const count = last.artifact.count,
      earlier = count - level.cases
    result.turn = levels.at(-1).observation
    exhibit(
      'search',
      'Search record',
      'Enumeration',
      'Observations 1–' + levels.length,
      levels.map((s) => s.observation).join('\n') +
        '\n' +
        count +
        ' total. Independently checked by subset dynamic programming.',
      p.weights.length
        ? 'Only the specified list was tested.'
        : 'Whole weights from 1 to ' +
            p.capacity +
            ' kg, with repeats. Every ordering gives the same sorted input.',
    )
    if (w) {
      const a = w.baseline.length,
        b = w.optimal.length,
        n = w.list.length,
        total = sum(w.list),
        byWeight = Math.ceil(total / p.capacity),
        byCount = Math.ceil(n / p.limit)
      const bound = Math.max(byWeight, byCount)
      const limited = byCount > byWeight
      const check = (arr) =>
        arr
          .flat()
          .sort((a, b) => b - a)
          .join() === w.list.join() && arr.every((x) => sum(x) <= p.capacity && x.length <= p.limit)
      requireRef(check(w.baseline) && check(w.optimal) && b >= bound && a >= b)
      result.type = 'packing'
      result.title =
        a === b
          ? 'Both packings need ' + boxes(b) + '.'
          : 'The same ' +
            number(n) +
            ' items fit in ' +
            boxes(b) +
            '. Heaviest first uses ' +
            number(a) +
            '.'
      result.lead = limited
        ? 'Each box can hold only ' +
          number(p.limit) +
          ' items. Any arrangement with more per box is now invalid.'
        : a > b
          ? 'The rule puts each item in the first box with room. That early choice can leave usable space split across boxes.'
          : 'For these weights the rule reaches the minimum. This one case cannot settle the general claim.'
      result.caption = limited
        ? 'Even with spare weight capacity, ' +
          number(b - 1) +
          ' boxes can take only ' +
          number((b - 1) * p.limit) +
          ' items.'
        : a > b
          ? 'Follow the letters between the two arrangements. The striped space is unused capacity.'
          : 'Both arrangements meet the same capacity and item limits.'
      result.proof =
        (limited
          ? n + ' items ÷ ' + p.limit + ' per box'
          : total + ' kg ÷ ' + p.capacity + ' kg per box') +
        ' gives a lower bound of ' +
        boxes(bound) +
        '. ' +
        (bound === b
          ? 'The optimal arrangement reaches it.'
          : 'Checking every feasible partition establishes the minimum.')
      result.scope = earlier
        ? 'Testing whole weights from 1 to ' +
          p.capacity +
          ' kg, with repeats, we found no failures in the ' +
          earlier.toLocaleString('en-US') +
          ' shorter lists. There were ' +
          level.failures.length +
          ' failures among ' +
          level.cases.toLocaleString('en-US') +
          ' lists of this size.'
        : 'Only this exact list was compared.'
      result.weights = w.list
      result.capacity = p.capacity
      result.limit = p.limit
      result.layout = [w.baseline, w.optimal].map((arr, index) => {
        const ids = w.list.map((weight, i) => ({ weight, id: String.fromCharCode(i + 65) }))
        return {
          name: index ? 'Optimal' : 'Heaviest first',
          bins: arr.map((x, i) => {
            const items = x.map(
              (v) =>
                ids.splice(
                  ids.findIndex((t) => t.weight === v),
                  1,
                )[0],
            )
            const key = 'box-' + index + '-' + i
            exhibit(
              key,
              (index ? 'Optimal' : 'Heaviest first') + ' · box ' + (i + 1),
              'Calculation',
              'Observation ' + levels.length,
              items.map((t) => t.id + ' (' + t.weight + ' kg)').join(' + ') +
                ' = ' +
                sum(x) +
                ' kg. ' +
                (p.capacity - sum(x)) +
                ' kg spare.',
              result.proof,
            )
            return { key, items, total: sum(x), spare: p.capacity - sum(x) }
          }),
        }
      })
      exhibit(
        'minimum',
        'Why this is optimal',
        'Proof',
        'Observation ' + last.id,
        w.list.join(' + ') + ' = ' + total + ' kg. ' + result.proof,
        result.scope,
      )
      result.action =
        p.limit === 2
          ? 'Test this list without an item limit.'
          : 'What changes if only two items fit in each box?'
    } else {
      result.type = 'null'
      result.title = 'The rule survived every list tested.'
      result.lead =
        'No smaller packing surfaced in ' +
        count +
        ' cases through size ' +
        level.size +
        '. Larger lists may still fail.'
    }
  } else if (p.method === 'table' && first.groups) {
    const src = r.sources[first.source - 1]
    requireRef(src)
    const lines = src.text.trim().split('\n'),
      header = lines[0].split(',')
    const days = []
    for (const group of first.groups) {
      requireRef(sum(group.points.map((v) => v.value)) / group.points.length === group.mean)
      for (const v of group.points) {
        const fields = lines[v.row - 1]?.split(',')
        requireRef(
          fields &&
            fields[p.group - 1].trim() === group.label &&
            Number(fields[p.value - 1]) === v.value,
        )
        const id = 'row-' + v.row
        days.push({ id, row: v.row, label: fields[0], value: v.value, group: group.label })
        exhibit(
          id,
          fields[0] + ' · ' + v.value + ' ' + first.column,
          'Recorded row',
          src.label + ' · ' + src.locator + ' · row ' + v.row,
          lines[0] + '\n' + lines[v.row - 1],
          'Supplied values. Calibration and sampling are unverified.',
        )
      }
    }
    const [a, b] = first.groups,
      delta = a.mean - b.mean
    result.type = 'table'
    result.days = days.sort((a, b) => a.row - b.row)
    result.unit = first.column
    result.groups = first.groups
    result.title =
      delta === 0
        ? 'The group means match.'
        : a.label +
          ' averaged ' +
          fmt(Math.abs(delta)) +
          (delta > 0 ? ' more' : ' less') +
          ' than ' +
          b.label +
          ' in ' +
          first.column +
          '.'
    result.lead =
      'This comparison covers ' +
      days.length +
      ' observations. The difference alone cannot establish cause.'
    result.caption = last.artifact.overlap
      ? 'The groups overlap. The averages hide day-to-day variation.'
      : 'The ranges separate in this sample. The next observation may differ.'
    result.turn = r.steps[0].observation
    exhibit(
      'means',
      'How the means compare',
      'Calculation',
      src.label + ' · ' + first.column,
      first.groups
        .map(
          (g) =>
            g.label +
            '  (' +
            g.points.map((t) => t.value).join(' + ') +
            ') ÷ ' +
            g.points.length +
            ' = ' +
            fmt(g.mean),
        )
        .join('\n'),
      result.caption,
    )
    const fixture = samples[1].sources[1]
    const clip = r.sources.find(
      (s) =>
        ['Fixture transcript', 'Manual transcript', 'User edited'].includes(s.kind) &&
        /^\d+[:.]/.test(s.locator) &&
        s.text,
    )
    if (clip) {
      result.quote = clip.text.slice(0, 270)
      result.time = clip.locator
      exhibit(
        'clip',
        clip.label,
        clip.kind,
        clip.locator,
        clip.text,
        'The transcript supplies no verified link to this installation or measurement period.',
      )
    }
    if (
      clip &&
      clip.label === fixture.label &&
      clip.text === fixture.text &&
      clip.kind === fixture.kind &&
      clip.locator === fixture.locator &&
      src.text === samples[1].sources[0].text &&
      p.group === 2 &&
      p.value === 3
    ) {
      result.type = 'solar'
      result.rights = 'Illustrated fixture and sample measurements · OpenExplora · CC BY 4.0'
      result.title = 'Lower average output on cloudy days. The cause is still open.'
      result.lead =
        'The log covers six June days. The clip gives no date or site, so we cannot match it to this roof.'
      const pct = fmt((100 * delta) / a.mean)
      result.caption =
        b.label +
        ' days averaged ' +
        fmt(b.mean) +
        ' kWh versus ' +
        fmt(a.mean) +
        ' kWh on ' +
        a.label.toLowerCase() +
        ' days. That’s ' +
        pct +
        '% less in this sample.'
      const brightest = Math.max(...b.points.map((x) => x.value)),
        lowest = Math.min(...a.points.map((x) => x.value))
      result.compare = [
        b.points.find((t) => t.value === brightest),
        a.points.find((t) => t.value === lowest),
      ]
      result.turn =
        'One cloudy day produced ' +
        brightest +
        ' kWh, more than the ' +
        lowest +
        ' kWh recorded on a clear day.'
      result.action =
        'Match the site and dates. Compare hourly sunlight, cloud cover, panel temperature and any inverter outages.'
      result.cues = [
        [
          'A claim about one roof',
          'Illustrated fixture · ' + clip.locator,
          '“' + clip.text + '”',
          'clip',
        ],
        ['What the log shows', 'Six sample days · kWh', result.caption, 'means'],
        [
          'What the log cannot show',
          'Cause unresolved',
          result.lead + ' ' + result.action,
          'row-' + b.points.find((t) => t.value === brightest).row,
        ],
      ].map(([title, label, text, id]) => ({
        title,
        label,
        text,
        id,
        seconds: Math.max(6, Math.ceil(text.split(' ').length / 2.5)),
      }))
    }
  } else if (p.method === 'retrieval') {
    const { baseline, chosen, random, corpus } = last.artifact
    requireRef(baseline && chosen && random && corpus)
    const pass =
      chosen.recall >= baseline.recall &&
      chosen.missed <= baseline.missed &&
      chosen.whitespaceTokens < baseline.whitespaceTokens
    requireRef(pass === last.artifact.passed)
    result.type = 'retrieval'
    result.scores = [baseline, chosen, random]
    result.title = pass
      ? 'The shorter selection kept every labeled passage.'
      : chosen.missed > baseline.missed
        ? 'A shorter excerpt dropped an exception.'
        : 'The shorter selection missed its target.'
    result.lead =
      (pass
        ? 'The selection passed a small retrieval test.'
        : 'Keep the full context. The rule required no loss of labeled evidence.') +
      ' This experiment measures retrieval on synthetic passages. Model accuracy needs a separate test.'
    result.caption =
      'Selected and random each kept ' +
      chosen.k +
      ' passages per document. Passage lengths differ. Counts use whitespace tokens across ' +
      chosen.citations.length +
      ' evaluation documents.'
    result.denominator = corpus.filter((x) => x[0] === 'test').reduce((n, x) => n + x[3].length, 0)
    result.turn =
      'Development recall was ' +
      fmt(100 * r.steps[1].artifact.recall) +
      '%. The selected method recovered ' +
      fmt(100 * chosen.recall) +
      '% on separate documents.'
    const miss = corpus
      .filter((x) => x[0] === 'test')
      .flatMap(([, q, text, gold]) =>
        gold
          .filter(
            (i) =>
              !chosen.citations
                .find((c) => c.q === q)
                ?.ids.includes('p' + (1 + Math.floor(i / 2)) + ' ¶' + (1 + (i % 2))),
          )
          .map((i) => ({
            q,
            text: text[i],
            context: text[gold[0]],
            id: 'p' + (1 + Math.floor(i / 2)) + ' ¶' + (1 + (i % 2)),
          })),
      )[0]
    if (miss) {
      result.missing = miss
      exhibit(
        'lost',
        'Missing evidence',
        'Labeled passage',
        miss.q + ' · ' + miss.id,
        miss.context + ' ' + miss.text,
        'Absent from the chosen context. The labels are synthetic.',
      )
    }
    result.scores.forEach((s, i) =>
      exhibit(
        'score-' + i,
        ['Full context', 'Selected', 'Random'][i],
        'Retrieval proxy',
        'Observation ' + last.id,
        JSON.stringify(s, null, 2),
        'Compare against all labeled targets before accepting a lower cost.',
      ),
    )
  } else if (p.recovery === 'outline/1') {
    result.outline = true
    result.label = 'Research plan · no verified extracts'
    result.lead = first.outline.test
    result.action = first.outline.challenge
    result.turn = 'No source-backed conclusion is available.'
  } else if (first.refs) {
    result.title = last.artifact.dispute
      ? 'The accounts disagree. The question is open.'
      : 'The evidence is still incomplete.'
    result.lead = last.observation
    result.turn = r.steps[0].observation
    if (p.search) {
      const count = new Set(first.refs.map((ref) => ref.source)).size
      result.label = 'Deep research · source review'
      result.title = count + (count === 1 ? ' source' : ' sources') + ' to review'
      result.lead = last.observation
    }
    const reading = r.model?.reading
    if (reading && !reading.unknown) {
      const source = r.sources[reading.source]
      result.title =
        reading.field[0].toUpperCase() +
        reading.field.slice(1) +
        ' · ' +
        reading.value +
        ' ' +
        reading.unit
      result.lead =
        'Recorded on ' +
        reading.date +
        ' in ' +
        source.label +
        ', line ' +
        reading.line +
        '. Instrument accuracy still needs a separate check.'
      result.action = 'Confirm the date, field and units against the original record.'
      exhibit(
        'reading',
        source.label,
        source.kind,
        source.locator + ' · line ' + reading.line,
        source.text.split(/\r?\n/)[reading.line - 1],
        'Checked against the full submitted extract.',
      )
    }
    for (const [i, ref] of first.refs.entries()) {
      const src = r.sources[ref.source - 1]
      requireRef(src?.text.includes(ref.text))
      if (
        reading &&
        !reading.unknown &&
        ref.source - 1 === reading.source &&
        ref.text.trim() === result.exhibits[0].body.trim()
      )
        continue
      exhibit(
        'passage-' + i,
        src.label,
        src.kind,
        ref.location,
        ref.text,
        'Reported passage. ' +
          ref.copies.length +
          ' duplicate copies excluded. Verify the original date and author.',
      )
    }
  }
  if (r.assembly) {
    const a = r.assembly,
      matched = !!a.conditionEdition
    const [left, right] = a.labels
    const evidence = [...a.inputs, ...a.methods]
    const gaps = matched ? last.artifact.matched : []
    const different = gaps.some((g) => g.delta > 0) && gaps.some((g) => g.delta < 0)
    const gap = fmt(Math.abs(a.delta))
    const pooled =
      left +
      ' averaged ' +
      (a.delta
        ? gap + ' ' + a.unit + ' ' + (a.delta > 0 ? 'more than ' : 'less than ')
        : 'the same as ') +
      right +
      ' overall.'
    const verdict = matched
      ? a.prediction.sign
        ? gaps.every((g) => g.delta * a.prediction.sign < 0)
        : gaps.some((g) => g.delta !== 0)
      : null
    const stage = r.series?.number || 1
    result.label = 'Revision ' + stage + ' · ' + (matched ? 'Matched comparison' : 'Open question')
    result.title = matched
      ? different
        ? 'The direction depends on ' + r.sources[0].text.split('\n')[0].split(',')[3] + '.'
        : last.artifact.reversed
          ? 'The gap reverses in every category.'
          : 'The groups do not consistently reverse.'
      : pooled
    result.lead = matched
      ? pooled + ' ' + result.turn
      : 'Comparable performance is unresolved. Different group mixes could explain this gap. A pooled comparison cannot isolate a cause.'
    result.caption = matched
      ? 'Each row compares both groups on the same measure. Select a row to inspect the arithmetic.'
      : 'Select a bar for its source measurement. A condition is missing for each key.'
    result.action = matched
      ? 'Check for corrections or test the pattern in another period with comparable assignments.'
      : 'Find a condition for each ' +
        a.scope[5] +
        ' in ' +
        a.scope[0] +
        '. Match exactly once per key.'
    result.continuity = {
      stage,
      reason:
        r.series?.reason ||
        (matched
          ? 'A matching condition was already available. This comparison is retrospective.'
          : 'First comparison for this Exploration.'),
      claim: a.prediction.claim + ' Alternative · ' + a.prediction.rival,
      forecast:
        verdict === null
          ? 'Waiting for a complete condition table.'
          : verdict
            ? 'The predicted pattern holds in this edition.'
            : 'The predicted pattern failed in this edition.',
      method: a.methods.length
        ? 'Prior reversals suggested checking group mix. The same test is available without them. No measurements crossed domains.'
        : 'No prior reversal was needed to select this test.',
      links: evidence.map((x, i) => {
        const kind = i >= a.inputs.length ? 'Method precedent' : x.source.locator.split('|')[1]
        const id = 'input-' + i
        const analogy = a.analogies[i - a.inputs.length]
        const mapping = analogy
          ? ' · ' + analogy.roles.map((m) => m.from + ' → ' + (m.to || 'needed')).join(', ')
          : ''
        exhibit(
          id,
          x.source.label,
          kind,
          x.source.locator,
          x.source.text,
          'Local source · ' + x.learned + mapping + ' · SHA-256 ' + x.source.sha256,
        )
        return { id, kind, label: x.source.label, run: x.run }
      }),
    }
    result.cues = [
      { title: 'Overall', text: pooled, id: matched ? 'match-0' : 'means', seconds: 6 },
      { title: 'Test the pattern', text: result.continuity.claim, id: 'assembly', seconds: 7 },
      {
        title: matched ? 'After matching' : 'What is missing',
        text: matched ? result.turn : result.action,
        id: matched ? 'match-1' : 'input-0',
        seconds: 10,
      },
    ]
    exhibit(
      'assembly',
      'How the table was built',
      'Input ledger',
      a.scope.join(' · '),
      JSON.stringify(a.rows, null, 2),
      a.transform + ' ' + a.assumption,
    )
  }
  if (r.lineage) {
    result.label =
      'Revision ' + (r.series?.number || 1) + ' · ' + (result.label || 'Source comparison')
  }
  return result
}

// A single decision drives the screen, report and portable artifact.
export function compose(r) {
  const s = project(r)
  if (
    !s ||
    !r.problem ||
    s.type === 'classifier' ||
    s.type === 'coverage' ||
    s.type === 'register' ||
    s.type === 'inquiry' ||
    s.type === 'outlook' ||
    s.type === 'figure' ||
    s.type === 'procedure'
  )
    return s
  if (r.assembly?.unit === 'Minutes') {
    for (const k of ['title', 'lead'])
      s[k] = s[k].replace(
        /(\d+(?:\.\d+)?) Minutes /g,
        (_, x) => x + (+x === 1 ? ' minute ' : ' minutes '),
      )
  }
  const p = r.problem,
    end = r.steps.at(-1).artifact
  let limitation = p.uncertainty,
    artifact = { type: 'next test', procedure: s.action },
    comparison = []
  const cost = end.cost?.rows ? end.cost : null
  if (cost) {
    const n = (x) => x.toLocaleString('en-US')
    const savings = cost.feasible - cost.feasibleExact
    s.title = cost.required
      ? savings
        ? 'Keep the cap and use exact placement.'
        : 'Keep the cap. Heaviest first already matches the minimum.'
      : 'A better score saved no boxes.'
    s.lead = cost.required
      ? 'The cap disqualifies ' +
        n(cost.rejected) +
        ' unrestricted placements. With the cap, exact placement saves ' +
        n(savings) +
        ' boxes against compliant heaviest first.'
      : 'Skip the optional three-item cap. It removed ' +
        n(cost.removedFailures) +
        ' apparent failures but used more boxes on ' +
        n(cost.moreBoxes) +
        ' of ' +
        n(cost.total) +
        ' lists. No list used fewer boxes.'
    s.turn =
      'The cap raised the minimum on ' +
      n(cost.raisedOptimum) +
      ' lists. Matching a higher minimum can look better even when the shipment needs more boxes.'
    for (const x of cost.rows)
      s.exhibits.push({
        id: 'cost-' + x.capacity,
        claim: 'finding-cost-' + x.capacity,
        name: x.capacity + ' kg · example order',
        kind: 'Verified placement',
        location: 'First list where the cap uses more boxes',
        body: JSON.stringify(x.witness, null, 2),
        scope:
          'This individual order illustrates the rule. The aggregate includes all eligible lists.',
      })
    limitation =
      'Simulation of seven-item orders at 14 and 15 kg. Each eligible list counts once. Actual order frequencies and labor costs are unknown.'
    if (cost.required)
      s.turn =
        'The handling rule costs ' +
        n(cost.feasible - cost.reference) +
        ' additional boxes over unrestricted heaviest first. That baseline violates the rule on ' +
        n(cost.rejected) +
        ' lists.'
    if (s.type === 'handling') s.caption = s.turn
    comparison = cost.required
      ? [
          ['Lists tested', n(cost.total)],
          ['Compliant heaviest first', n(cost.feasible) + ' boxes'],
          ['Compliant minimum', n(cost.feasibleExact) + ' boxes'],
          ['Savings from exact placement', n(savings) + ' boxes'],
        ]
      : [
          ['Lists tested', n(cost.total)],
          ['More boxes under cap', n(cost.moreBoxes)],
          ['Fewer boxes under cap', n(cost.fewerBoxes)],
          ['Apparent failures removed', n(cost.removedFailures)],
        ]
    s.action =
      (cost.required
        ? 'Retain the three-item constraint. '
        : 'Leave the item count unrestricted. ') +
      (savings
        ? 'Test exact placement on a week of orders.'
        : 'Keep heaviest first for this sample.') +
      ' Record handling time as well as box count.'
    artifact = {
      type: 'packing rule',
      limit: cost.required ? 3 : null,
      algorithm: cost.selected,
      scope: 'Seven whole weights, 14 or 15 kg, total at most two loads, common scales excluded',
      totals: cost,
    }
  } else if (p.schedule && s.schedules) {
    const [fixed, moving, win] = s.schedules
    const adopt = win.worst - fixed.worst >= p.minimumGain
    s.title = adopt
      ? 'Change the timing. Keep the reading count.'
      : 'Keep the current schedule for now.'
    s.lead =
      'The best schedule covers at least ' +
      win.worst +
      ' of ' +
      s.slots +
      ' possible starts, versus ' +
      fixed.worst +
      ' for fixed timing. Your minimum gain is ' +
      p.minimumGain +
      '.'
    comparison = [
      ['Fixed offset', fixed.worst],
      ['Moving offset', moving.worst],
      ['Best minimum', win.worst],
      ['Irregular drift', s.tests[1].worst],
    ]
    limitation =
      'Simulated event starts. Under faster drift the candidate’s worst-case coverage is ' +
      s.tests[0].worst +
      ' of ' +
      s.slots +
      '.'
    const offsets = (adopt ? win : fixed).offsets
    s.action =
      'Use offsets ' +
      offsets.join(', ') +
      ', one per minute. Start at slot zero and read every ' +
      offsets.length +
      ' slots from that offset. Check against an independent event log.'
    artifact = {
      type: 'schedule',
      offsets,
      slotsPerMinute: s.slots,
      readsPerMinute: p.schedule.reads,
      minuteSlots: offsets.map((x) =>
        Array.from({ length: p.schedule.reads }, (_, j) => x + j * offsets.length),
      ),
      drifts: win.drifts,
      scores: adopt ? win.scores : fixed.scores,
    }
  } else if (end.policies) {
    const [full, short, protectedResult] = end.policies
    comparison = end.policies.map((x) => [
      x.policy + ' · ' + x.tokens + ' words',
      x.retained + ' / ' + x.needed,
    ])
    s.title = 'Keep full context as the default.'
    s.lead =
      'The shortcut kept ' +
      short.retained +
      ' of ' +
      full.needed +
      ' required passages in ' +
      short.tokens +
      ' whitespace tokens instead of ' +
      full.tokens +
      '. It lost an exception. Protecting qualifiers retained ' +
      protectedResult.retained +
      ' in ' +
      protectedResult.tokens +
      '.'
    limitation =
      'Three synthetic holdouts measure evidence retention. A complete selection still needs an answer-quality test on fresh questions.'
    s.action =
      'Test the protected selection on unseen documents. Require every exception and a supported answer before switching.'
    artifact = {
      type: 'retrieval policy',
      baseline: 'full',
      candidate: 'Keep the top two passages plus qualifying clauses',
      benchmark: end.policies,
    }
  } else if (s.type === 'transit' && end.flux) {
    s.title = !end.confirmed
      ? 'The predicted timing failed.'
      : end.shared.length
        ? 'The comparison star dimmed too.'
        : 'The signal repeated. Its cause is open.'
    s.lead =
      'The first ' +
      end.cut +
      ' days predicted dips on days ' +
      end.predictions.join(', ') +
      '. ' +
      end.shared.length +
      ' dips also affected the comparison star.'
    limitation =
      'A repeating signal alone cannot identify a planet. Shared dimming can indicate an instrument effect.'
    s.action =
      'Observe both stars with a second detector at day ' +
      (end.predictions.at(-1) + end.period) +
      ' and on neighboring days. Check whether the dip follows only the target across instruments.'
    artifact = {
      type: 'observation protocol',
      procedure: s.action,
      period: end.period,
      controlDays: end.shared,
      forecast: end.predictions,
    }
  } else if (s.continuity)
    limitation =
      'Group differences describe these observations. Unmeasured conditions could still explain the gap.'
  else if (s.type === 'research') limitation = s.analysis.reason || s.action
  else if (s.type === 'review')
    limitation = r.plan.recovery
      ? 'This plan proposes a test. No evidence was available to verify an answer.'
      : 'A source statement alone cannot establish the claim.'
  if (r.lineage?.version === 'connection/1') {
    s.bridge = r.lineage.report
    if (s.type === 'review') {
      s.title =
        s.bridge.kind === 'conflict'
          ? 'A new account challenges the earlier one.'
          : 'A new source changes what we can check.'
      s.lead = s.bridge.reason
      s.action = s.bridge.next
      artifact = { type: 'source comparison', ...s.bridge }
    }
  }
  s.decision = { problem: p, limitation, comparison, artifact, revision: r.series?.number || 1 }
  return s
}
