// Interpret a request and a header. Never infer a rule by looking at a reserved answer.
const words =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(
    ' ',
  )
const clean = (t) =>
  t.toLowerCase().replace(/\b[a-z]+\b/g, (x) => (words.includes(x) ? String(words.indexOf(x)) : x))
const unit = (t) =>
  /seconds?|secs?\b/i.test(t)
    ? 1
    : /hours?|hrs?\b/i.test(t)
      ? 3600
      : /minutes?|mins?\b/i.test(t)
        ? 60
        : 0
export function intent(question) {
  const q = question.toLowerCase()
  if (
    /\b(deadlines?|due dates?|tardy|tardiness|late|on.time|cutoffs?|finish(?:ing)? time|changeover|setup time|switching time|sequence|best order)\b/.test(
      q,
    ) &&
    /\b(orders?|reorder|grouping|sequence|batch\w*|switch\w*|changeover|schedul\w*|deadlines?|tardy|setup)\b/.test(
      q,
    )
  )
    return 'optimize'
  if (
    /\b(infer|recover|predict|derive|learn|reconstruct|find|deduce|discover)\b/.test(q) &&
    /\b(rule(?! out)|equation|formula|function|calculation|relationship|mapping)\b/.test(q)
  )
    return 'induce'
  if (
    /\b(pairs?|paired|matched pairs|within each|leave.one.out|robust|outlier|sensitive to|single observation)\b/.test(
      q,
    ) &&
    /compar|effect|change|difference|better|higher|lower|outlier|sensitive|robust|increase|decrease|caus/.test(
      q,
    )
  )
    return 'estimate'
}
const failure = (base, issue) => ({
  ...base,
  issue,
  check: 'Resolve this input before comparing alternatives.',
  outcome: base.outcome || 'No defensible estimate yet',
  fixed: 'Keep the original question and all rows.',
  baseline: 'Reviewed extracts',
})
export function propose(question, sources, review = {}) {
  const goal = intent(question)
  const q = clean(question)
  const base = { version: 'proposal/1', goal: goal || 'unknown', question }
  const sets = sources
    .map((s, i) => ({ i, lines: s.text.trim().split(/\r?\n/) }))
    .filter((x) => x.lines.length > 1 && x.lines[0].includes(','))
  if (!goal) return failure(base, 'Describe the decision, comparison or rule you want to test.')
  const reject = (x) => failure(base, x)
  const select = sets.filter(
    (x) =>
      goal !== 'optimize' ||
      /due|deadline|limit|cut.?off|promis|by\b|target|latest|end\b/i.test(x.lines[0]),
  )
  const data = select.length ? select : sets
  if (data.length !== 1)
    return reject(
      'Supply one identifiable table with a unique key and measured columns. Separate competing tables.',
    )
  const { i, lines } = data[0]
  const h = lines[0].split(',').map((x) => x.trim())
  Object.assign(base, { source: i, headers: h, rows: lines.length - 1 })
  if (
    new Set(h.map((x) => x.toLowerCase())).size !== h.length ||
    h.some((x) => !x || x.length > 60 || x.includes('"')) ||
    h.length > 8 ||
    lines.length > 301
  )
    return reject('Use distinct unquoted headings and at most 300 rows and eight columns.')
  const notes = sources
    .filter((s, j) => j !== i && !sets.some((x) => x.i === j))
    .map((x) => clean(x.text))
    .join('\n')
  const find = (re, skip = []) =>
    h.findIndex((x, i) => !skip.includes(i) && re.test(x.toLowerCase()))
  const byName = (name) => h.findIndex((x) => x.toLowerCase() === name)
  if (goal === 'optimize') {
    const id = Math.max(
      0,
      find(/^(id|key|job|task|name|item|ticket|ref|code|order|lot|run|sample)([ _-]?id)?$/),
    )
    const due = find(/due|deadline|cut.?off|limit|promis|latest|by\b|target|end\b/, [id])
    let duration = find(
      /duration|length|processing|work|minutes?|seconds?|hours?|mins?\b|time|secs?\b|runtime|takes|service/,
      [id, due],
    )
    let group = h.findIndex(
      (x, k) =>
        ![id, due, duration].includes(k) &&
        x.length > 1 &&
        q.split(/\W+/).includes(x.toLowerCase()),
    )
    const rest = h.map((_, j) => j).filter((j) => ![id, due, duration, group].includes(j))
    if (rest.length === 1) {
      if (duration < 0) duration = rest[0]
      else if (group < 0) group = rest[0]
    }
    if ([due, duration, group].includes(-1) || h.length !== 4)
      return reject(
        'Identify the row key, category, elapsed time and cutoff. Use time units in headings or notes.',
      )
    const all = notes + '\n' + q
    if (
      /\b(?:[2-9]|multiple|parallel) (?:machines?|servers?|processors?|resources?|lines?|devices?)|predecessor|not all .*ready|release times?|not ready|interruptions required|must (?:precede|follow|start)|cannot (?:follow|start)|different start times/.test(
        all,
      )
    )
      return reject(
        'This test requires one resource, all rows available at time zero and no precedence rules. Supply a feasible single-resource subset.',
      )
    const scale =
      unit(h[duration]) ||
      unit(
        notes.match(
          /(?:times?|units?|values?) (?:are |given )?(?:in )?(?:minutes?|seconds?|hours?|mins?|secs?)/,
        )?.[0] || '',
      ) ||
      unit(all)
    if (/first [^.]{0,30}(?:costs|requires|takes) [1-9]/.test(all))
      return reject(
        'A nonzero initial charge needs an initial category. Confirm the first setup rule.',
      )
    if (
      (h[duration].includes('(') && !unit(h[duration])) ||
      (h[due].includes('(') && !unit(h[due]))
    )
      return reject('Use matching units of time for duration and cutoff.')
    if (!scale) return reject('State the time unit for duration, cutoff and transition cost.')
    const range = all.match(
      /\b(\d+)\s*(?:through|to|–|-)\s*(\d+)\s*(?:whole )?(seconds?|minutes?|hours?|mins?|secs?)/,
    )
    const matches = [
      ...all.matchAll(
        /(?:switch\w*|chang(?:eover|ing)\w*|transition\w*|set.?up|clean(?:ing)?|reset\w*|retool\w*)[^.\n\d]{0,52}?(\d+(?:\.\d+)?)\s*[- ]?(seconds?|minutes?|hours?|mins?|secs?)/g,
      ),
    ]
    const rates = [...new Set(matches.map((x) => (+x[1] * unit(x[2])) / 60))]
    if (/(?:switch\w*|changeover|setup)\s*(?:is |takes |costs )?(?:free|instant)/.test(all))
      rates.push(0)
    if (new Set(rates).size > 1)
      return reject(
        'The extracts give conflicting change times. Confirm a single value or a bounded range.',
      )
    const r = range ? [+range[1], +range[2]] : null
    if (r && (r[0] > r[1] || r[1] - r[0] > 15))
      return reject('Use an increasing range of up to 16 whole time steps.')
    const costs = r
      ? Array.from({ length: r[1] - r[0] + 1 }, (_, k) => ((k + r[0]) * unit(range[3])) / 60)
      : rates
    const primary =
      review.priority ||
      (/(?:finish|elapsed|total time|makespan|completion|duration).{0,32}(?:first|matters most|priority|primary)|(?:prioriti[sz]e|first minimize|above all).{0,22}(?:finish|elapsed|completion|duration|time)/.test(
        q,
      )
        ? 'elapsed'
        : 'late')
    const strict = /strictly before|exactly .*does not count|ties (?:fail|are late)/.test(all)
    Object.assign(base, {
      id,
      duration,
      due,
      group,
      scale: [(unit(h[duration]) || scale) / 60, (unit(h[due]) || scale) / 60],
      costs,
      primary,
      strict,
      baseline: 'Rows in listed order. Also test contiguous groups of ' + h[group] + '.',
      outcome:
        primary === 'elapsed'
          ? 'Finish earliest, then minimize missed cutoffs.'
          : 'Minimize missed cutoffs, then finish earliest.',
      fixed:
        'One resource, all rows ready, first setup free. ' +
        (strict ? 'Finish before ' : 'Finish by ') +
        h[due] +
        '. ' +
        (costs.length ? 'Change cost in minutes · ' + costs.join(', ') : 'Change cost unknown.'),
      check:
        'Test every feasible order against a separate subset calculation. Inspect the closest change in the decision.',
    })
    if (!costs.length)
      return {
        ...base,
        issue:
          'Measure elapsed time between unlike categories, excluding processing. Repeat at least twice and supply the change time and unit with this table.',
      }
    if (costs.some((x) => x > 100000) || /negative|(?:takes|costs) -\d/.test(all))
      return reject('Provide a nonnegative change cost in the stated unit.')
    return base
  }
  const id = 0
  if (goal === 'induce') {
    const named = h.filter((x, k) => k && q.split(/\W+/).includes(x.toLowerCase()))
    const target = named.length === 1 ? byName(named[0].toLowerCase()) : h.length - 1
    const features = h.map((_, i) => i).filter((k) => k !== id && k !== target)
    if (features.length < 1 || features.length > 4 || lines.length < 7)
      return reject(
        'Supply a key, one to four predictors and at least six complete examples including two fresh checks.',
      )
    return {
      ...base,
      id,
      target,
      features,
      cut: Math.max(4, Math.floor((lines.length - 1) * 0.7)),
      baseline: 'Copy one measured input unchanged.',
      outcome:
        'Recover ' + h[target] + ' exactly from ' + features.map((k) => h[k]).join(', ') + '.',
      fixed: 'Use the last rows once for confirmation. Treat unlabelled values as dimensionless.',
      check:
        'Reject a formula on any nonmatching row. Verify the remaining examples independently.',
    }
  }
  if (h.length !== 3 || lines.length < 4)
    return reject(
      'Supply an identifier and two comparable measurements per matched unit, with at least three independent pairs.',
    )
  const units = h.slice(1).map((x) => x.match(/\(([^)]+)\)/)?.[1] || '')
  if (units[0] !== units[1])
    return reject('Check the scales and supply both measurements in the same unit.')
  return {
    ...base,
    id,
    left: 1,
    right: 2,
    unit: units[0],
    causal: /caus|attribut|prove/.test(q),
    baseline: h[1],
    outcome: 'Average paired change from ' + h[1] + ' to ' + h[2] + '.',
    fixed: 'One complete pair per ' + h[0] + '. Equal weight per pair.',
    check:
      'Remove each pair in turn and check the direction. Contrast with a median if it changes.',
  }
}
