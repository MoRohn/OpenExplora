import { measure } from '../web/measurements.js'
import { researchOutline } from '../web/plans.js'
import { classify } from './classifier.mjs'
import { coverage } from './coverage.mjs'
import { register } from './register.mjs'
import { inquiry } from './inquiry.mjs'
import { outlook } from './outlook.mjs'
import { figure } from './figure.mjs'
import { procedure } from './procedure.mjs'
import { exploration } from './trials.mjs'
import { discover, research } from './research.mjs'
import { transit, stratify } from './field.mjs'
import { search } from './packing.mjs'
import { checkLevel } from './check.mjs'
import { handlingCost } from './cost.mjs'
import { experiment, comparePolicies } from './retrieval.mjs'
function citations(run) {
  const seen = new Map(),
    lines = []
  for (const [index, s] of run.sources.entries()) {
    for (const [i, raw] of s.text.split(/\n|(?<=[.!?])\s+/).entries()) {
      const text = raw.trim()
      if (!text) continue
      const key = text.toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, ' ')
      const ref = {
        source: index + 1,
        location: s.locator + ' · passage ' + (i + 1),
        text: text.slice(0, 600),
      }
      if (seen.has(key)) {
        seen.get(key).copies.push([index + 1, i + 1])
        continue
      }
      ref.copies = []
      seen.set(key, ref)
      lines.push(ref)
    }
  }
  if (run.plan.search) {
    // Rank the frozen extracts with the Deep Research index. Give each source
    // a passage before showing another passage from the same document.
    const trace = discover(run.plan.search, run.sources)
    const terms = run.plan.search.split(' ')
    const score = (ref) => {
      const words = new Set(ref.text.toLowerCase().match(/[\p{L}\p{N}]+/gu))
      return terms.filter((w) => words.has(w)).length
    }
    const order = new Set([...trace.ranked, ...run.sources.keys()])
    const ranked = lines
      .map((ref) => ({ ref, score: score(ref) }))
      .filter((item) => item.score)
      .sort((a, b) => b.score - a.score)
    const refs = new Set()
    for (const index of order) {
      const best = ranked.find(({ ref }) => ref.source === index + 1)
      if (best) refs.add(best.ref)
    }
    for (const { ref } of ranked) refs.add(ref)
    return [...refs].slice(0, 20)
  }
  const words = run.question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []
  const rank = (s) => words.reduce((a, w) => a + Number(s.text.toLowerCase().includes(w)), 0)
  return lines.sort((a, b) => rank(b) - rank(a)).slice(0, 20)
}
function table(run) {
  const { group: g, value: v } = run.plan
  const index = run.sources.findIndex((s) => s.text.includes(',') && s.text.includes('\n'))
  const lines = (run.sources[index]?.text || '').trim().split('\n')
  const [head, ...rows] = lines.map((l) => l.split(',').map((x) => x.trim()))
  const data = new Map()
  if (g === v || !head[g - 1] || !head[v - 1] || lines.some((l) => l.includes('"'))) return null
  for (const [i, r] of rows.entries()) {
    const label = r[g - 1],
      n = r[v - 1]
    if (
      !label ||
      r.length !== head.length ||
      !/^[-+]?\d+(\.\d+)?$/.test(n) ||
      !Number.isFinite(+n) ||
      Math.abs(+n) > 1e12
    )
      return null
    if (!data.has(label)) data.set(label, [])
    data.get(label).push({ row: i + 2, value: +n })
  }
  if (data.size !== 2) return null
  return {
    source: index + 1,
    column: head[v - 1],
    groups: Array.from(data, ([label, points]) => ({
      label,
      points,
      mean: points.reduce((a, p) => a + p.value, 0) / points.length,
    })),
  }
}
export function observe(run, precomputed, at) {
  const { plan: p, steps } = run,
    i = steps.length
  const event = (observation, next, artifact, done = false) => ({
    id: i + 1,
    because: i || null,
    observation,
    next,
    artifact,
    done,
  })
  if (p.observations === 'series/1') {
    const { count, answer, evidence, notes, checks } = measure(p.search, run.sources)
    return i
      ? event(answer, checks[0], { evidence, notes }, true)
      : event(
          'Checked ' + count + ' input rows against the measurement plan.',
          'Recompute group comparisons from the saved rows.',
          { count },
        )
  }
  if (p.method === 'classifier') return classify(run, event)
  if (p.method === 'coverage') return coverage(run, event)
  if (p.method === 'register') return register(run, event)
  if (p.method === 'inquiry') return inquiry(run, event)
  if (p.method === 'outlook') return outlook(run, event)
  if (p.method === 'figure') return figure(run, event)
  if (p.method === 'procedure') return procedure(run, event)
  if (p.method === 'handling') {
    if (!i)
      return event(
        'Compare identical seven-item lists at 14 and 15 kg.',
        p.required
          ? 'Reject placements above three items. Compare heaviest first with exact placement.'
          : 'Test whether a three-item limit saves any boxes. Compare exact placement separately.',
        {
          goal: run.problem,
          rule: 'Minimize total boxes across unique unscaled lists weighing at most twice capacity. Count every loss.',
        },
      )
    const cost = handlingCost(p.required)
    return event(
      'The cap saved boxes on ' +
        cost.fewerBoxes +
        ' lists and used more on ' +
        cost.moreBoxes +
        '.',
      'Check actual order frequencies and handling costs before adopting the rule.',
      { cost },
      true,
    )
  }
  if (p.method === 'discovery') {
    const step = exploration(run, event, at)
    if (p.brief && step.done && steps[0]?.artifact.design.type === 'packing')
      step.artifact.cost = handlingCost(p.required)
    return step
  }
  if (p.method === 'research') return research(run, event)
  if (p.method === 'transit') return transit(run, event)
  if (p.method === 'matched') return stratify(run, event)
  if (p.method === 'packing') {
    if (i && steps[i - 1].artifact.cases) {
      const levels = steps.map((x) => x.artifact),
        last = levels.at(-1)
      if (last.failures.length || p.weights.length || i >= p.max) {
        const totals = levels.map((l) => checkLevel(p, l)),
          count = totals.reduce((s, t) => s + t.cases, 0)
        const w = last.witness,
          h = last.failures.length
        const statement = h
          ? (p.weights.length
              ? 'This list breaks the rule.'
              : `The smallest failure needs ${last.size} items.`) +
            ` Heaviest first uses ${w.baseline.length} boxes. Only ${w.optimal.length} are needed.`
          : w
            ? `Both methods use ${w.optimal.length} boxes for this list.`
            : `No failure in ${count.toLocaleString('en-US')} lists through ${i} items.`
        return event(
          statement,
          h
            ? 'Change the item limit to test whether spare room still matters.'
            : 'Try a different capacity or extend the search. This result only covers the tested lists.',
          { checker: 'subset-dp/1', totals, count },
          true,
        )
      }
    }
    const size = p.weights.length || i + 1,
      level = precomputed ?? search(p, size)
    const h = level.failures.length
    return event(
      `${h} ${h === 1 ? 'failure' : 'failures'} in ${level.cases.toLocaleString('en-US')} ${size}-item ${level.cases === 1 ? 'list' : 'lists'}.`,
      h
        ? 'A smaller packing challenges the rule. Check every list again using subset dynamic programming.'
        : size >= p.max || p.weights.length
          ? 'Reached the limit. Independently check the minimum.'
          : `The rule survived. Add one item and exhaust size ${size + 1}.`,
      level,
    )
  }
  if (p.method === 'retrieval') {
    const step = experiment(i, steps, event)
    if (p.brief && i === 0)
      step.artifact.protocols = [
        'Full context',
        'Top two by shared terms',
        'Top two plus qualifying passages. Preserve every required passage and exception.',
      ]
    if (p.brief && step.done) step.artifact.policies = comparePolicies()
    return step
  }
  if (p.method === 'table') {
    const t = table(run)
    if (!t)
      return event(
        'The rows cannot support this comparison.',
        'Supply a simple CSV with two groups, one numeric column and consistent units. Check decimals and missing cells.',
        {},
        true,
      )
    const [a, b] = t.groups,
      fmt = (x) => Number(x.toFixed(3))
    if (!i)
      return event(
        `Mean ${t.column} was ${fmt(a.mean)} for ${a.label} and ${fmt(b.mean)} for ${b.label}.`,
        a.mean === b.mean
          ? 'Check whether equal averages hide different ranges.'
          : 'Check for overlap before generalizing.',
        t,
      )
    const [low, high] = a.mean <= b.mean ? [a, b] : [b, a]
    const overlap =
      Math.max(...low.points.map((x) => x.value)) >= Math.min(...high.points.map((x) => x.value))
    return event(
      `${low.label} averaged ${fmt(high.mean - low.mean)} less than ${high.label} in ${t.column}. ${overlap ? 'Individual values overlap.' : 'These samples separate.'}`,
      'Check the units and repeat with fresh, matched observations. Other conditions could explain the difference.',
      { overlap },
      true,
    )
  }
  if (p.recovery === 'outline/1') {
    const outline = researchOutline(run.question)
    return event(outline.title, outline.challenge, { outline }, true)
  }
  if (p.search === null)
    return event(
      'This question remains open.',
      'No external search ran. Define a measurable outcome and compare it against a baseline or try Deep Research online.',
      {},
      true,
    )
  const refs = p.search && i ? steps[0].artifact.refs : citations(run)
  if (p.search && !refs.length)
    return event(
      'No usable passages matched “' + p.search + '”.',
      'Try a broader search or narrow the question to a measurable outcome.',
      {},
      true,
    )
  if (!refs.length)
    return event(
      'There is no source to check yet.',
      'Add a dated primary account or a table of observations. Specify an outcome and what would count against it.',
      {},
      true,
    )
  if (!i)
    return event(
      `Found ${refs.length} distinct passages in the review and ${refs.reduce((s, r) => s + r.copies.length, 0)} repeated copies.`,
      'Look for a denial or a change of units in the leading passages.',
      { refs },
    )
  const negative = (r) => /\b(no|not|never|false|cannot|denied)\b/i.test(r.text)
  const units = [
    ...new Set(
      refs.flatMap(
        (r) => r.text.toLowerCase().match(/\b(?:kg|lbs?|kwh|mwh|wh|km|miles?)\b/g) || [],
      ),
    ),
  ]
  if (p.search) {
    const terms = p.search.split(' ')
    const covered = new Set(
      refs.flatMap((ref) => ref.text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []),
    )
    const missing = terms.filter((w) => !covered.has(w))
    const qualified = refs.filter(negative).map((ref) => ref.source)
    return event(
      (missing.length
        ? 'The selected passages don’t mention “' + missing.join('”, “') + '”. '
        : 'The selected passages mention all the search terms. ') +
        (units.length > 1 ? 'Check the units before comparing measurements. ' : '') +
        'These extracts alone cannot settle the question.',
      'Check the quoted passages in context and compare the original studies before drawing a conclusion.',
      { units, missing, qualified },
      true,
    )
  }
  const dispute = refs.some(negative) && refs.some((r) => !negative(r))
  return event(
    (units.length > 1
      ? 'Different units need review. '
      : dispute
        ? 'The sources may disagree. '
        : 'No clear contradiction surfaced. ') + 'The claim remains unresolved.',
    units.length > 1
      ? 'Normalize units and check decimal points against the original.'
      : 'Check dates and common origins. Request a dated record from the person who measured or decided this.',
    { units, dispute },
    true,
  )
}
