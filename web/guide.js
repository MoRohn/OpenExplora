// Studio owns the human choices. The checker still receives a concrete, replayable plan.
import { infer, problemFor } from './plans.js'

export const directions = [
  ['focused', 'Quick check', 'Test the main idea and verify the answer.'],
  ['deep', 'Deep dive', 'Allow more time and test sensitivity where supported.'],
  ['ongoing', 'Keep exploring', 'Revisit the answer as you add local evidence.'],
]
export const tierFor = (p, demo = false) =>
  !demo && ['idle', 'keep'].includes(p.mode)
    ? 'ongoing'
    : p.depth === 'focused'
      ? 'focused'
      : 'deep'

export function withDirection(p, level, demo = false) {
  const depth =
    directions.some(([id]) => id === level) && (!demo || level !== 'ongoing') ? level : 'deep'
  return {
    ...p,
    recheck:
      depth === 'deep' && ['matched', 'procedure'].includes(p.method) ? 'omission/1' : undefined,
    depth,
    mode: depth === 'ongoing' ? (p.mode === 'idle' ? 'idle' : 'keep') : 'once',
    seconds: depth === 'focused' ? 30 : demo ? 60 : 90,
  }
}

function inspectColumns(q, sources) {
  const sheet = sources.find((s) => s.text.includes(',') && s.text.includes('\n'))
  if (!sheet || sheet.text.includes('"')) return
  const [head, ...rows] = sheet.text
    .trim()
    .split(/\r?\n/)
    .map((l) => l.split(',').map((x) => x.trim()))
  if (
    !rows.length ||
    head.some((h) => !h || h.length > 80) ||
    new Set(head.map((h) => h.toLowerCase())).size !== head.length ||
    head.length > 200 ||
    rows.some((r) => r.length !== head.length)
  )
    return
  const cols = head.map((label, index) => {
    const values = rows.map((r) => r[index])
    const numeric = values.every((x) => /^[-+]?\d+(\.\d+)?$/.test(x) && Math.abs(Number(x)) <= 1e12)
    const pair = new Set(values).size === 2 && values.every(Boolean)
    const mentioned = label
      .toLowerCase()
      .match(/[\p{L}]{3,}/gu)
      ?.some((x) => q.toLowerCase().includes(x))
    return { label, index: index + 1, pair, numeric, mentioned }
  })
  const best = (eligible, score) => {
    const a = cols.filter(eligible).sort((a, b) => score(b) - score(a))
    return a.length && (!a[1] || score(a[0]) > score(a[1])) ? a[0] : null
  }
  const group = best(
    (x) => x.pair && !/^(id|date|day|index|row|key|year|sample|time)$/i.test(x.label),
    (x) =>
      4 * Number(/group|cohort|treatment|class|arm|condition/i.test(x.label)) +
      2 * Number(!x.numeric) +
      Number(!!x.mentioned),
  )
  if (!group) return
  const value = best(
    (x) =>
      x.numeric && x !== group && !/^(?:id|day|date|year|index|row|sample|time)$/i.test(x.label),
    (x) =>
      2 * Number(!!x.mentioned) + Number(/value|score|output|change|amount|rate/i.test(x.label)),
  )
  if (value) return { group: group.index, value: value.index }
}

const checkAccounts = /\b(disagree|contradict|testimony|credible|conflict)\w*\b/i
export function routePlan(q, sources) {
  const plan = infer(q, sources)
  // Without rows a procedure has no inputs. Research the question instead.
  if (!sources.length && plan.method === 'procedure') plan.method = 'evidence'
  if (!sources[0]?.locator?.startsWith('OE1|') && plan.method === 'table' && checkAccounts.test(q))
    plan.method = 'evidence'
  // A word in a document alone cannot redirect a question into a packing simulation.
  if (
    plan.method === 'packing' &&
    !/\b(?:boxes|box|bin|bins|packing|pack|heaviest|first.fit)\b/i.test(q)
  )
    plan.method = sources.some((s) => s.text.includes(',') && s.text.includes('\n'))
      ? 'table'
      : 'evidence'
  if (
    plan.method === 'evidence' &&
    !sources.length &&
    /\b(citations?|exceptions?)\b/i.test(q) &&
    /shorten|less text|cut|reduc|compress/i.test(q)
  )
    plan.method = 'retrieval'
  if (plan.method === 'matched' && sources[0].text.split('\n')[0].split(',').length !== 4)
    plan.method = 'table'
  if (plan.method === 'table' && !sources[0]?.locator?.startsWith('OE1|')) {
    const columns = inspectColumns(q, sources)
    if (
      columns &&
      !/\b(classif\w*|nearest neighbou?rs?|train a model|regression|predict\w*|forecast\w*|median|correlation)\b/i.test(
        q,
      )
    )
      Object.assign(plan, columns)
    else plan.method = 'evidence'
  }
  return plan
}

// Only ambiguous, ordinary tabular questions invite a second local routing opinion.
// Protected experiments, objectives, time bounds, and column choices are immutable.
export function routesFor(q, sources, p) {
  if (
    p.method !== 'table' ||
    sources[0]?.locator?.startsWith('OE1|') ||
    !inspectColumns(q, sources)
  )
    return [p.method]
  if (
    /\b(mean|average|compare|difference|higher|lower|more|less|fewer|increased?|decreased?)\b/i.test(
      q,
    )
  )
    return [p.method]
  return ['table', 'evidence']
}

export function guidance(q, p, sources) {
  const purpose = problemFor(q, p, sources)
  const method = p.method
  if (method === 'procedure')
    return (
      purpose.proposal.issue ||
      {
        optimize:
          purpose.proposal.primary === 'elapsed'
            ? 'I’ll try different orders to find the earliest finish.'
            : 'I’ll look for the order that meets the most deadlines.',
        estimate:
          'I’ll compare matched observations and check whether a single pair changes the result.',
        induce: 'I’ll look for a rule in the examples, then try it on cases kept aside.',
      }[purpose.proposal.goal] ||
      'I’ll check which comparisons the supplied measurements can support.'
    )
  if (method === 'table') {
    const labels = sources
      .find((x) => x.text.includes(',') && x.text.includes('\n'))
      ?.text.split('\n')[0]
      .split(',')
    if (routesFor(q, sources, p).length > 1)
      return 'I’ll check whether the measurements support a group comparison and flag any gaps in the evidence.'
    return labels?.[p.value - 1] && labels?.[p.group - 1]
      ? 'I’ll compare the average “' +
          labels[p.value - 1].trim() +
          '” for each group in “' +
          labels[p.group - 1].trim() +
          '”.'
      : 'I’ll check which rows can be compared in the same units.'
  }
  if (method === 'handling' || (method === 'discovery' && !purpose.schedule))
    return purpose.required
      ? 'I’ll compare placements that respect the three-item limit.'
      : 'I’ll check whether the three-item limit actually saves boxes.'
  if (method === 'evidence' && !sources.length)
    return 'I’ll look for relevant sources and compare the passages that address your question. Adding your own sources is optional.'
  if (method === 'evidence' && sources[0]?.locator?.startsWith('OE1|'))
    return 'I’ll check this record for evidence that could change a related answer.'
  if (method === 'evidence' && checkAccounts.test(q))
    return 'I’ll look for where the accounts agree and where the evidence conflicts.'
  if (method === 'evidence' && sources.some((s) => s.text.includes(',') && s.text.includes('\n')))
    return 'I’ll review the sources for evidence. I couldn’t identify a supported numerical comparison.'
  return {
    classifier:
      'I’ll compare the first two features with all features using one nearest neighbor. Keep test labels separate to score the predictions.',
    retrieval: 'I’ll shorten the sample passages and check for missing citations or exceptions.',
    research:
      'I’ll trace the claim back to the original readings and check whether any corrections change the result.',
    transit: 'I’ll predict the next dip and check whether a nearby star dims at the same time.',
    matched:
      'I’ll compare the groups under similar conditions to see if the overall pattern holds.',
    coverage: 'Compare weekly totals with the same hours of operation.',
    register:
      'I’ll compare both treatments of provisional readings and check which edition governs the date.',
    inquiry:
      'I’ll suggest what to check next. With a complete set of reviews I’ll replay eight approaches and show what each missed.',
    outlook:
      'I’ll test each forecast against the next reading and compare it with using the last value.',
    discovery: 'I’ll try other sampling patterns without increasing the number of readings.',
    packing: 'I’ll check whether another arrangement fits the same items into fewer boxes.',
    evidence: 'I’ll look for independent support, conflicting accounts and missing evidence.',
    figure: 'I’ll compare the two marks on the same scale and flag any uncertainty in the image.',
  }[method]
}

export function directionNote(pkg) {
  if (!pkg.record.plan.depth || pkg.record.plan.depth === 'focused') return
  const c = pkg.challenge
  if (!c?.rows?.length) return
  const changed = c.rows.filter((x) => x.changed)
  const first = changed[0] || c.rows[c.focus] || c.rows[0]
  return { title: c.question, summary: c.summary, example: first.label, detail: first.detail }
}
