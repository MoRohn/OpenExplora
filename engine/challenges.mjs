// Post-run sensitivity analysis. These calculations never select a winner.
// Limit output and exclude user paths from filenames.
import { boxCost } from './cost.mjs'
import { minimum } from './check.mjs'
import { firstFit, partition } from './packing.mjs'
import { score } from './retrieval.mjs'
const fmt = (n) => String(+n.toFixed(3))
const sign = (n) => (n > 0 ? '+' + fmt(n) : fmt(n))
export function challenge(r, s) {
  if (!s || s.type === 'classifier' || r.plan.observations === 'series/1') return null
  const rows = []
  let costs
  let question = '',
    method = '',
    reference = '',
    summary = ''
  function add(label, value, detail, changed, ref) {
    rows.push({ label, value, detail, changed, ref })
  }
  if (s.type === 'coverage') {
    const a = s.decision.artifact
    if (!a.valid) return null
    question = 'Does one weekday decide it?'
    method =
      'For each date, omit it and the same weekday a week later. Subtract week one from week two using only paired hours.'
    reference = 'hours-0'
    for (const x of a.checks)
      add('Omit ' + x.date, x.totals[1] - x.totals[0], x.totals.join(' → '), !x.agrees, 'hours-0')
    summary = s.turn
  } else if (s.type === 'inquiry') {
    const a = s.decision.artifact
    if (!a.closed) return null
    question = 'Could another order have found more sooner?'
    reference = 'trial'
    method =
      'Difference in average recovery from the locked trial, in percentage points. Each approach saw only its own previous checks.'
    for (const t of a.all) {
      const delta = 100 * (t.reward - a.all[a.rule].reward)
      add(
        t.name,
        delta,
        t.path.map((x) => a.rows[x.i].id).join(' → '),
        delta > 0,
        'review-' + t.path[0].i,
      )
    }
    summary = s.turn
  } else if (s.type === 'outlook') {
    const a = s.decision.artifact
    question = 'Where did the forecast help or hurt?'
    reference = 'forecast'
    method =
      'Subtract the specialist’s absolute error from the error of carrying the previous value forward. Positive values favor the specialist.'
    a.rows.forEach((x, i) =>
      add(
        (a.step === 6 ? 'Hour ' : 'Year ') + x.at,
        x.baseError - x.error,
        x.method +
          ' predicted ' +
          fmt(x.value) +
          ' against ' +
          fmt(x.actual) +
          '. Previous reading ' +
          fmt(x.carry) +
          '.',
        x.error > x.baseError,
        'point-' + i,
      ),
    )
    summary = s.turn
  } else if (s.type === 'discovery') {
    reference = 'step-3'
    if (s.schedules) {
      question = 'What changes when the event moves differently?'
      method =
        'Minimum detected starts across each set of drifts. The irregular test shifts consecutive events by 0, +1, −1 slots in a repeating cycle.'
      for (const [i, x] of [...s.schedules, ...s.tests].entries())
        add(
          ['Fixed', 'Moving', 'Optimized', 'Faster drift', 'Irregular'][i],
          x.worst,
          'Drifts ' +
            x.drifts.join(', ') +
            ' give ' +
            x.scores.join(', ') +
            ' distinct starts respectively.',
          i > 2 && x.worst !== s.schedules[2].worst,
          i < 2 ? 'step-3' : i === 2 ? 'step-4' : 'step-5',
        )
      summary = 'The last two comparisons reuse the winning schedule outside its design conditions.'
    } else if (s.rows) {
      question = 'Where does the error rate change?'
      method =
        'Percentage point change in greedy failure rate under the cap. A positive value means more failures. Each list is compared with its own optimum under each rule.'
      for (const [i, group] of [s.rows, s.nearby, s.confirmation].entries())
        for (const x of group) {
          const outside = x.outside
          const layout = (solver, k) =>
            solver(x.witness, x.capacity, k)
              .map((b) => '[' + b.join(' + ') + ']')
              .join(' ')
          const arrangements = x.witness
            ? [x.n, x.limit]
                .map(
                  (k) =>
                    (k === x.n ? 'Free' : 'Cap ' + k) +
                    ' · greedy ' +
                    layout(firstFit, k) +
                    ' vs optimal ' +
                    layout(partition, k) +
                    '.',
                )
                .join(' ')
            : ''
          const detail =
            x.free +
            ' → ' +
            x.tight +
            ' of ' +
            x.total +
            ' within the group.' +
            (outside.total
              ? ' Outside, ' + outside.free + ' → ' + outside.tight + ' of ' + outside.total + '.'
              : '') +
            (x.witness
              ? ' Example where the rules differ · ' + x.witness.join(', ') + ' kg. ' + arrangements
              : '')
          if (x.total)
            add(
              x.n + ' items · ' + x.capacity + ' kg',
              (100 * (x.tight - x.free)) / x.total,
              detail,
              i === 1 && !x.pass,
              ['step-3', 'step-4', 'step-6'][i],
            )
        }
      summary =
        'The five- and seven-item checks at 13 kg are exploratory. A failure counts only when a better valid packing exists.'
      if (
        s.revision?.selected.n === 7 &&
        s.protocol.selected.band === '≤2 loads' &&
        s.protocol.selected.limit === 3
      ) {
        costs = [6, 7].flatMap((n) => [14, 15].map((c) => boxCost(n, c)))
        const total = (k) => costs.filter((x) => x.n === 7).reduce((n, x) => n + x[k], 0)
        const fmt = (n) => n.toLocaleString('en-US')
        summary +=
          ' In the seven-item follow-up, the cap used more boxes on ' +
          fmt(total('moreBoxes')) +
          ' of ' +
          fmt(total('total')) +
          ' lists and fewer on ' +
          fmt(total('fewerBoxes')) +
          '. On ' +
          total('removedAtSameCost') +
          ' lists a failure disappeared while the greedy box count stayed the same.'
      }
    }
  } else if (s.type === 'research' && s.analysis.current) {
    const a = s.analysis
    if (!a.missed.length) return null
    question = 'What would the missing readings have to show?'
    method =
      'These are scenarios, not recovered measurements. Use the same hypothetical daily value for every missing mark. Bars show the percentage change in the complete-window means.'
    reference = 'current'
    const [g, h] = a.current.groups
    const slope = (h.total - h.n) / h.total - (g.total - g.n) / g.total
    const tie = slope ? (g.sum / g.total - h.sum / h.total) / slope : null
    const max = Math.max(...a.covered.map((r) => r.value))
    const settings = [
      ...new Set([0, max / 2, max, ...(tie !== null && tie >= 0 ? [tie] : [])]),
    ].sort((a, b) => a - b)
    for (const v of settings) {
      const means = [g, h].map((t) => (t.sum + v * (t.total - t.n)) / t.total)
      if (!means[0]) continue
      const pct = v === tie ? 0 : 100 * (means[1] / means[0] - 1)
      add(
        fmt(v) + ' ' + a.unit,
        pct,
        means.map(fmt).join(' → ') + ' ' + a.unit + ' per day. ' + sign(pct) + '% change.',
        Math.sign(pct) !== Math.sign(a.current.percent),
        'current',
      )
    }
    summary =
      tie !== null && tie >= 0
        ? 'With ' +
          fmt(tie) +
          ' ' +
          a.unit +
          ' per missing day, the two full-period means would tie. The register cannot tell us what those days produced.'
        : 'The missing days still prevent a complete comparison.'
  } else if (s.type === 'packing') {
    question = 'When does heaviest first waste space?'
    method =
      'Keep the same items. Compare first-fit decreasing with the exact subset minimum under each constraint.'
    reference = 'minimum'
    const base = s.layout[0].bins.length - s.layout[1].bins.length
    const variants = []
    for (let c = Math.max(...s.weights); c <= 12; c++) variants.push([c, s.limit])
    for (const k of [1, 2, 3, 10]) if (k !== s.limit) variants.push([s.capacity, k])
    for (const [c, k] of variants) {
      const b = firstFit(s.weights, c, k),
        n = minimum(s.weights, c, k),
        gap = b.length - n
      const best = partition(s.weights, c, k)
      if (best.length !== n) throw Error('Independent minimum differs')
      const list = (bins) => bins.map((bin) => '(' + bin.join(' + ') + ')').join(' ')
      add(
        c + ' kg · ' + (k === 10 ? 'any count' : k + ' max'),
        gap,
        'Heaviest first uses ' +
          b.length +
          ' ' +
          list(b) +
          '. The minimum is ' +
          n +
          (gap ? ' ' + list(best) : '') +
          '.',
        gap !== base,
        reference,
      )
      rows.at(-1).variant = { capacity: c, limit: k }
    }
    const failed = rows.filter((x) => x.value > 0).length
    summary =
      'The rule uses an extra box in ' +
      failed +
      ' of ' +
      rows.length +
      ' settings for this list. Each bar counts excess boxes.'
  } else if (s.days && s.days.length > 2) {
    question = 'Could a single reading reverse the result?'
    reference = 'means'
    const [a, b] = s.groups
    const base = a.mean - b.mean
    method =
      'Remove one row at a time and recompute ' +
      a.label +
      ' minus ' +
      b.label +
      ' for ' +
      s.unit +
      '. Original gap ' +
      sign(base) +
      '.'
    for (const d of s.days.slice(0, 30)) {
      const means = s.groups.map((g) =>
        g.label !== d.group
          ? g.mean
          : g.points.length > 1
            ? (g.mean * g.points.length - d.value) / (g.points.length - 1)
            : null,
      )
      if (means.includes(null)) continue
      const delta = means[0] - means[1]
      add(
        'Skip ' + d.label,
        delta,
        'Remove ' +
          d.value +
          ' from ' +
          d.group +
          '. The new averages are ' +
          means.map(fmt).join(' and ') +
          '.',
        Math.sign(delta) !== Math.sign(base),
        d.id,
      )
      rows.at(-1).variant = { source: r.steps[0].artifact.source, omit: d.row }
    }
    const flips = rows.filter((x) => x.changed).length
    summary =
      (flips
        ? flips + ' of ' + rows.length + ' omissions change the sign.'
        : 'The sign holds across all ' + rows.length + ' valid omissions.') +
      ' These checks cannot establish cause.' +
      (s.days.length > 30 ? ' Limited to the first 30 rows.' : '')
  } else if (s.type === 'transit') {
    question = 'How much does the dip threshold matter?'
    reference = 'forecast'
    method =
      'Count nights below each brightness threshold for the target and comparison together. The bars count shared dips. This reuses the observations for diagnosis only.'
    const shared = r.steps.at(-1).artifact.shared.length
    for (const t of [97.5, 98, 98.25, 98.5, 99, 99.5, 99.9, 100]) {
      const dips = s.flux.filter((d) => d.target < t)
      const both = dips.filter((d) => d.control < t)
      add(
        'Below ' + t + '%',
        both.length,
        dips.length +
          ' target dips. ' +
          (both.length
            ? 'Shared on nights ' + both.map((d) => d.day).join(', ') + '.'
            : 'No coincident dips.'),
        both.length !== shared,
        both.length ? 'night-' + both[0].day : reference,
      )
    }
    summary =
      'At 99%, ' +
      shared +
      ' dips coincide. ' +
      rows.filter((x) => !x.changed).length +
      ' of ' +
      rows.length +
      ' cutoffs give that same count.'
  } else if (
    s.type === 'procedure' &&
    r.plan.recheck === 'omission/1' &&
    s.decision.artifact.type === 'paired comparison'
  ) {
    const p = r.problem.proposal
    const pairs = r.sources[p.source].text
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((line) => {
        const cells = line.split(',').map((x) => x.trim())
        return { key: cells[p.id], delta: Number(cells[p.right]) - Number(cells[p.left]) }
      })
    if (pairs.length < 4) return null
    const total = pairs.reduce((a, x) => a + x.delta, 0)
    // Keep output bounded. Extremes and reversal counts cover every double omission.
    let min,
      max,
      flips = 0,
      count = 0
    for (let i = 0; i < pairs.length; i++)
      for (let j = i + 1; j < pairs.length; j++) {
        const value = (total - pairs[i].delta - pairs[j].delta) / (pairs.length - 2)
        count++
        if (Math.sign(value) !== Math.sign(total)) flips++
        if (!min || value < min.value) min = { value, i, j }
        if (!max || value > max.value) max = { value, i, j }
      }
    reference = 'input-' + p.source
    question = 'What if two pairs were missing?'
    method =
      'Leave out every combination of two pairs and recompute the mean change in ' +
      p.unit +
      '. These are sensitivity checks on the same observations.'
    summary =
      flips +
      ' of ' +
      count +
      ' double omissions changed the sign or moved the mean to or from zero.'
    add(
      'All pairs',
      total / pairs.length,
      'Original mean change in ' + p.unit + '.',
      false,
      reference,
    )
    for (const [label, x] of [
      ['Lowest mean', min],
      ['Highest mean', max],
    ])
      add(
        label,
        x.value,
        'Omit ' +
          pairs[x.i].key +
          ' and ' +
          pairs[x.j].key +
          ' together. Average the remaining ' +
          (pairs.length - 2) +
          ' pairs in ' +
          p.unit +
          '.',
        Math.sign(x.value) !== Math.sign(total),
        reference,
      )
  } else if (s.type === 'matched') {
    question = 'Which comparison changes the direction?'
    reference = 'match-0'
    const [pool, ...groups] = s.comparisons
    method =
      'Subtract ' +
      s.groups[1] +
      ' from ' +
      s.groups[0] +
      ' in ' +
      s.unit +
      '. Give each condition equal weight.'
    const average = groups.reduce((a, x) => a + x.delta, 0) / groups.length
    for (const [i, c] of s.comparisons.entries()) {
      add(
        c.name,
        c.delta,
        c.stats
          .map((t) => t.group + ' ' + fmt(t.mean) + ' (n = ' + t.rows.length + ')')
          .join(' versus ') + '.',
        Math.sign(c.delta) !== Math.sign(pool.delta),
        'match-' + i,
      )
    }
    add(
      'Equal weights',
      average,
      'Add the ' + groups.length + ' matched differences, then divide by ' + groups.length + '.',
      Math.sign(average) !== Math.sign(pool.delta),
      reference,
    )
    summary =
      'Balancing the conditions moves the gap from ' +
      sign(pool.delta) +
      ' to ' +
      sign(average) +
      '.'
    if (r.plan.recheck === 'omission/1' && groups.length >= 2) {
      let changed = 0
      const total = groups.reduce((acc, x) => acc + x.delta, 0)
      for (const [i, g] of groups.entries()) {
        const value = (total - g.delta) / (groups.length - 1)
        const flip = Math.sign(value) !== Math.sign(average)
        if (flip) changed++
        add(
          'Omit ' + g.name,
          value,
          'Recalculate the equal-weight gap without ' + g.name + ' in ' + s.unit + '.',
          flip,
          'match-' + (i + 1),
        )
      }
      method += ' Then omit one condition at a time and compare with the equal-weight gap.'
      summary +=
        ' ' +
        changed +
        ' of ' +
        groups.length +
        ' condition omissions changed its sign or moved it to or from zero.'
    }
  } else if (s.type === 'retrieval') {
    reference = 'score-1'
    question = 'How short can the context get?'
    method =
      'Rank passages by shared query words. Compare how many of the ' +
      s.denominator +
      ' labels are retained at each length on the same three documents. This is an exploratory audit after the test.'
    for (let k = 1; k <= 4; k++) {
      const a = score('test', k)
      add(
        k + ' per document',
        Math.round(a.recall * s.denominator),
        a.whitespaceTokens +
          ' whitespace tokens. ' +
          a.missed +
          (a.missed === 1 ? ' exception missing. ' : ' exceptions missing. ') +
          a.citations.map((t) => t.q + ' (' + t.ids.join(', ') + ')').join(' · ') +
          '.',
        a.recall !== 1,
        reference,
      )
    }
    summary =
      'The first complete selection uses ' +
      rows.find((x) => !x.changed).label +
      '. Fresh documents are needed before changing the default.'
  } else if (s.type === 'review' && s.exhibits.length) {
    question = 'How much reporting is repeated?'
    method =
      'Count duplicate excerpts after case and punctuation normalization. Reworded quotations can escape this test.'
    reference = s.exhibits[0].id
    for (const [i, x] of r.steps[0].artifact.refs.entries()) {
      add('Passage ' + (i + 1), x.copies.length, x.text, x.copies.length > 0, s.exhibits[i].id)
    }
    summary =
      rows.reduce((a, t) => a + t.value, 0) +
      ' repeated copies appear in the review. Repetition cannot establish independent corroboration.'
  } else if (s.type === 'null') {
    question = 'How much of the search came last?'
    reference = 'search'
    method = 'Count newly tested lists at each size.'
    for (const x of r.steps.slice(0, -1))
      add(x.artifact.size + ' items', x.artifact.cases, x.observation, false, reference)
    summary = 'These counts describe coverage within the tested range only.'
  }
  return rows.length
    ? {
        version: 'sensitivity/1',
        ...(costs ? { costs } : {}),
        question,
        summary,
        method,
        reference,
        focus: Math.max(
          0,
          s.type === 'packing'
            ? rows.findIndex(
                (x) => x.variant.limit === s.limit && x.variant.capacity === s.capacity,
              )
            : rows.findIndex((x) => x.changed),
        ),
        rows,
      }
    : null
}
