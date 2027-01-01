import { measuredBrief } from './measurements.js'
// Offline analysis shared by preview, saved results and the portable checker.
// All charts and claims derive from the retained passages. Never change the signed record.
import { researchOutline } from './plans.js'
const words = (s) =>
  s
    .replace(/\bU\.?S\b\.?/g, 'USA')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) || []
const measured =
  /\d(?:[.,]\d+)?\s*(?:%|°|per\b|million|billion|times|fold|[kmgpt]?(?:wh?|g|m|l|hz)\b|hours?|days?|years?|usd)|[$€£]\s*\d/i
const outcome =
  /\b(found|show(?:ed|s|n)?|observed|measured|estimated?|result(?:ed|s)?|increase[ds]?|decrease[ds]?|higher|lower|reduc\w+|improve\w*|compared|demonstrat\w+|associated|conclude\w*|achieve[ds]?)\b/i
const caveat =
  /\b(however|but|unless|only if|limited|limitations?|cannot|uncertain\w*|constraints?|barriers?|trade.offs?|no significant|did not|depends? on|sensitive to|remains? unclear|in contrast|challenges?)\b/i
const scenario =
  /\b(projected|projections?|simulated|scenarios?|modeled|modelled|simulation|could|would|predicted|potentially)\b/i
const cost = /\b(costs?|prices?|afford\w*|cheap\w*|expensive|budget|lcoe|usd)\b/i
const scale =
  /\b(supply|capacity|potential|demand|resource[s]?|reliab\w+|scal\w+|storage|limits?|availability)\b/i
const environment = /\b(emissions?|carbon|co2|greenhouse|pollution|environmental|life.cycle)\b/i

const price = /\b(costs?|prices?|cheaper|expensive|lcoe|usd|eur)\b|[$€£]/i
const quantity = /\d\s*[kmgpt]?wh\b/i
const priceRate =
  /(?:[0-9]|usd|eur|[$€£]).{0,24}(?:per|\/)\s*(?:[km]wh|(?:kilo|mega)watt[ -]hour)\b/i
const delivered =
  /\b(lcoe|leveli[sz]ed|system cost[s]?|cost of (?:energy|electricity)|coe|electricity price[s]?)\b/i
const emissions = /\b(emissions?|carbon footprint|greenhouse|co2|pollution)\b/i
const potential = /\b(technical|economic|feasible) potential[s]?\b/i
const balancing =
  /\b(storage|intermittenc\w*|shortfall|scarcity|variability|transmission|reliability|backup)\b/i
const electricity = /\b(electricity|grid|wind|photovoltaic|solar|renewables?|generation)\b/i
const powerQuestion = (q) =>
  /\benergy\b/i.test(q) && /\b(clean|renewable|carbon|electricity|power)\b/i.test(q)
const generation =
  /\b(electricity|grid|power|storage|renewables?|solar|wind|photovoltaics?|hydropower|generation|nuclear|energy sources|energy transition)\b/i
const absolute = /\b(unlimited|infinite|always|never|everywhere|guaranteed|limitless)\b/i

// When a question names an intervention and an outcome, keep them together
// through query broadening and passage ranking.
const singular = (term) =>
  term.replace(/([^aeiou])ies$/, '$1y').replace(/([a-z]{2,}[^siu])s$/, '$1')
function relationship(terms) {
  const at = terms.findLastIndex((term) =>
    /^(?:affected|influenced|reduced|improved|affect|change|influence|increase|decrease|lower|raise|reduce|improve|cause|prevent|versus|vs)s?$/.test(
      term,
    ),
  )
  if (
    at < 1 ||
    at >= terms.length - 1 ||
    /^(?:between|from|since|over|during|in|after|before|\d+)$/.test(terms[at + 1])
  )
    return
  const outcomes = terms
    .slice(at + 1)
    .filter(
      (t) =>
        !/^(?:summer|winter|spring|autumn|average|annual|daily|overall|total|long|short|term|more|less|than)$/.test(
          t,
        ),
    )
  return [terms[at - 1], ...(outcomes.length ? outcomes : terms.slice(at + 1))]
}

// Ignore context words when identifying the measure. A shared setting alone
// cannot establish a conflicting outcome (e.g. counts versus temperature).
export function outcomeKey(pair) {
  return (
    pair
      ?.slice(1)
      .filter(
        (t) =>
          !/^(?:cities|countries|regions|areas|places|settings|locations|groups|during|across|among|after|before|compared|between|over|under|\d+)$/i.test(
            t,
          ),
      )
      .at(-1) || pair?.[1]
  )
}
export function anchors(terms) {
  return terms
    .filter(
      (t) =>
        t.length > 1 &&
        !/^(?:\d+|much|many|change[ds]?|compare[ds]?|different|between|versus|during|after|before|average|first|second|overall|other|more|less|than|take|impact|effect|relationship)$/i.test(
          t,
        ),
    )
    .slice(0, 2)
}
const overlap = (terms, text) => {
  const tokens = new Set(words(text).map(singular))
  return terms.filter((t) => tokens.has(singular(t)))
}
const observedTrend =
  /\b(?:increased|decreased|grew|declined|rose|fell|doubled|tripled|shifted|expanded|dropped|remained stable)\b/i
const asksChange = (q) => /\b(?:changed|changes|trends?|evolved)\b/i.test(q)
const designOnly =
  /\b(?:we (?:used|measured|monitored|collected)|aim(?:s|ed)? to|seek[s]? to|was measured (?:at|using)|were measured (?:at|using))\b/i
// Distinguish an observed outcome from a hypothesis, an objective,
// or the exposure in a study of a different response.
const proposal =
  /\b(?:notion that|assumption that|hypothes(?:is|iz\w+|is\w+)|common belief|aims? to|designed to|objective (?:was|is)|to investigate whether|to determine whether|sought to)\b/i
// A number is informative only when the outcome occurs nearby in
// the same clause. Keep the entire sentence and its original attribution.
function quantified(text, pair) {
  if (!pair) return false
  const targets = pair
    .slice(1)
    .filter((t) => !/^(cities|regions|countries|areas|across|during|between|among)$/.test(t))
  return text.split(/[;:]|,\s+(?:and |whereas |while )?/i).some((part) => {
    if (
      !/\b(?:increas\w+|reduc\w+|decreas\w+|declin\w+|fall|fell|less|more|lower|higher|gained?|gain|dropped|rose|retained|reached|compared|difference|estimated?)\b/i.test(
        part,
      )
    )
      return false
    return [...part.matchAll(/\d+(?:\.\d+)?\s*(?:%|°[CF]|[mk]?g\b|mm\b|[kMG]?Wh\b)/gi)].some(
      (m) => {
        const around = part.slice(Math.max(0, m.index - 75), m.index + 68)
        return (
          overlap([outcomeKey(pair)], around).length ||
          (targets.length > 1 &&
            overlap(targets, around).length &&
            overlap([pair[0]], text).length &&
            /\b(?:more|less)\b.+\bthan\b/i.test(text))
        )
      },
    )
  })
}
// Parse the original wording before the search tokenizer drops shared nouns
// and prepositions. A passage about either group in isolation is insufficient.
function explicitComparison(question) {
  const match = question?.match(
    /^how (?:do|does|did|would) (.+?) compare (?:with|to) (.+?) (?:in terms of|in|for|on) (.+)/i,
  )
  if (!match) return
  const clean = (s) =>
    words(s).filter((t) => !/^(?:the|a|an|and|of|to|their|its|overall|average|total)$/.test(t))
  const left = clean(match[1]),
    right = clean(match[2])
  const distinct = (a, b) => a.filter((t) => !overlap([t], b.join(' ')).length)
  const arms = [distinct(left, right), distinct(right, left)]
  const measures = match[3]
    .split(/\band\b/i)
    .map(clean)
    .filter((a) => a.length)
  if (!arms.every((a) => a.length) || !measures.length) return
  const direct = (text) =>
    arms.every((a) => overlap(a, text).length === a.length) &&
    measures.every((a) => overlap(a, text).length === a.length) &&
    /\b(?:compared|than|relative|versus|vs|difference|similar|higher|lower|more|less|increased|decreased|reduced|exceeded|outperformed)\b/i.test(
      text,
    ) &&
    !proposal.test(text) &&
    !designOnly.test(text)
  // Rank incomplete evidence separately. These quotes must never enter
  // the finding list, charts or a computed comparison.
  function leads(sources) {
    const metric = measures.flat()
    const items = []
    for (const [index, source] of sources.entries()) {
      const scope = source.label + ' ' + source.text
      const groups = (s) => arms.filter((a) => overlap(a, s).length).length
      const covered = groups(scope)
      if (!covered) continue
      for (const { text } of passages(source, metric)) {
        const hits = overlap(metric, text).filter((t) => t !== 'use')
        if (
          !hits.length ||
          proposal.test(text) ||
          designOnly.test(text) ||
          /to evaluate|to compare|we investigate/i.test(text)
        )
          continue
        if (
          !/\b(?:higher|lower|longer|shorter|more|less|greater|outperformed|increased|decreased|reduced|exceeded|similar|compared|than)\b/i.test(
            text,
          )
        )
          continue
        if (!groups(text) && !(covered === 2 && measured.test(text) && hits.length > 1)) continue
        const score = hits.length * 2 + groups(text) + covered + (measured.test(text) ? 3 : 0)
        items.push({ source, index, text, score, label: 'Partial evidence' })
      }
    }
    return items
      .sort((a, b) => b.score - a.score)
      .filter((a, i, rows) => rows.findIndex((b) => a.text === b.text) === i)
      .slice(0, 2)
  }
  return { direct, leads }
}
function relevantResult(text, terms) {
  if (proposal.test(text) || designOnly.test(text)) return false
  const pair = relationship(terms)
  if (pair) {
    const key = outcomeKey(pair)
    const parts = text.split(
      /\b(?:as|when|with increasing|in response to|under rising|due to higher)\b/i,
    )
    if (
      parts.length > 1 &&
      !overlap([key], parts[0]).length &&
      parts.slice(1).some((p) => overlap([key], p).length) &&
      /\b(?:higher|lower|greater|less|improved|reduced)\b/i.test(parts[0])
    )
      return false
    if (!overlap([key], text).length && !quantified(text, pair)) return false
  }
  if (asksChange(terms.join(' ')) && observedTrend.test(text)) {
    const focus = anchors(terms)
    if (
      !overlap(focus, text).length &&
      !/\b(?:over (?:a |the )?(?:past |last )?(?:decade|years?|century)|since (?:19|20)\d{2})\b/i.test(
        text,
      )
    )
      return false
  }
  return true
}
const segments = new Intl.Segmenter('en', { granularity: 'sentence' })
function passages(source, terms) {
  const query = terms.join(' ')
  const power = powerQuestion(query)
  const pair = relationship(terms)
  // Segmenters can split a taxonomic or other abbreviation from a
  // parenthesized measurement. Rejoin using the exact original span.
  const spans = []
  for (const s of segments.segment(source.text)) {
    if (spans.length && /^\s*\(\s*[<>±+-]?\d/.test(s.segment)) spans[spans.length - 1] += s.segment
    else spans.push(s.segment)
  }
  return spans
    .map((segment) => segment.trim())
    .filter((text) => text.length >= 36 && text.length <= 440 && /[.!?][”"’)]?$/.test(text))
    .map((text) => {
      const hits = overlap(terms, text)
      const key = outcomeKey(pair)
      const score =
        Math.min(hits.length, 3) * 2 +
        (quantified(text, pair) ? 55 : 0) +
        (pair && observedTrend.test(text) && measured.test(text) ? 16 : 0) +
        (pair && outcome.test(text) && overlap(pair.slice(1), text).length === pair.length - 1
          ? 8
          : 0) +
        (asksChange(query) && observedTrend.test(text) && !scenario.test(text) ? 25 : 0) +
        (pair &&
        /\b(?:increase[ds]?|decrease[ds]?|warm(?:ing|er|ed)|cool(?:ing|er|ed)|reduce[ds]?|gain|declin\w+)\b/i.test(
          text,
        )
          ? 10
          : 0) -
        (designOnly.test(text) && !observedTrend.test(text) ? 35 : 0) +
        (pair && hits.includes(pair[0]) && hits.includes(key) ? 14 : 0) +
        (pair && hits.includes(key) && measured.test(text) ? 12 : 0) +
        (!pair && !power && anchors(terms).every((t) => hits.includes(t)) ? 8 : 0) +
        (power && delivered.test(text) && priceRate.test(text) ? 12 : 0) +
        (power && /emissions?/i.test(text) && measured.test(text) ? 8 : 0) +
        (power && potential.test(text) && quantity.test(text) ? 14 : 0) +
        (power && balancing.test(text) && quantity.test(text) ? 10 : 0) +
        (power && priceRate.test(text) && price.test(text) ? 12 : 0) +
        (power && environment.test(text) && measured.test(text) ? 5 : 0) +
        (measured.test(text) ? 6 : 0) +
        (outcome.test(text) ? 4 : 0) +
        (caveat.test(text) ? 2 : 0) +
        (cost.test(query) && price.test(text) ? 4 : 0) -
        (/^(?:furthermore|moreover|in addition|therefore|secondly|it |these |this |they |such )/i.test(
          text,
        )
          ? 3
          : 0) -
        (/^(?:in this|this (?:study|paper|article|review) (?:aims|examines|explores|discusses)|the aim)/i.test(
          text,
        )
          ? 6
          : 0)
      return { text, score, hits }
    })
    .sort((a, b) => b.score - a.score)
}

// Derive the same brief before publication and on reopening the saved extracts.
// The portable record stays compatible with readers that predate this Web view.
export function researchBrief({ plan, sources, question }) {
  if (plan.observations === 'series/1') return measuredBrief({ question, plan, sources })
  if (plan.recovery === 'outline/1' && !sources.length) {
    const outline = researchOutline(question)
    const { years } = datedScope(question, [])
    if (years.length) {
      outline.test =
        'Find dated measurements for ' +
        years.join(' and ') +
        '. Check units, coverage and denominators in the original tables before comparing groups or periods.'
      outline.challenge =
        'Repeat the comparison after removing the largest observation or shifting the dates. Check whether the conclusion changes.'
    }
    return {
      outline,
      question,
      sources,
      answer: outline.test,
      action: outline.challenge,
      paragraphs: ['No verified extracts were available. The question remains open.'],
      coverage: [],
      findings: [],
      checks: [outline.challenge],
    }
  }
  if (!plan.search || !sources.length) return
  const terms = words(plan.search)
  const pair = relationship(terms)
  const { years: requested } = datedScope(question || plan.search, terms)
  const compare = explicitComparison(question)
  const endpoints = (c) =>
    requested.length > 1 &&
    requested.every((t) => c.hits.includes(t)) &&
    (observedTrend.test(c.text) ||
      outcome.test(c.text) ||
      /\b(?:percent|compared|from)\b/i.test(c.text))
  const namedEffect = (row) => {
    if (!pair || !quantified(row.text, pair)) return false
    const subject = terms.slice(0, terms.indexOf(pair[0]) + 1)
    const title = overlap(terms, row.source.label)
    return (
      row.hits.includes(pair[0]) ||
      (anchors(subject).every((t) => title.includes(t)) &&
        title.includes(outcomeKey(pair)) &&
        overlap(pair.slice(1), row.text).length >= Math.min(2, pair.length - 1))
    )
  }
  const candidates = sources
    .flatMap((source, index) => passages(source, terms).map((row) => ({ ...row, index, source })))
    .filter(
      (row) => !pair || !/\bhow (?:much|many)\b/i.test(question || plan.search) || namedEffect(row),
    )
    .filter((row) => !compare || compare.direct(row.text))
    .filter((row) => powerQuestion(plan.search) || relevantResult(row.text, terms))
    .filter(
      (row) =>
        !asksChange(plan.search) ||
        anchors(terms).every((t) => overlap([t], row.source.text + ' ' + row.source.label).length),
    )
    .filter(
      (row) =>
        row.hits.length ||
        (asksChange(plan.search) && observedTrend.test(row.text)) ||
        (powerQuestion(plan.search)
          ? generation.test(row.text) ||
            price.test(row.text) ||
            potential.test(row.text) ||
            balancing.test(row.text)
          : overlap(terms, row.source.label).length >= Math.min(terms.length, 2)),
    )
    .sort((a, b) => b.score - a.score)
  const findings = []
  const add = (label, match) => {
    const best = candidates.find(
      (c) =>
        match(c) &&
        (!findings.length || requested.length < 2 || endpoints(c)) &&
        (!findings.length ||
          !pair ||
          !['Limits and exceptions', 'A second perspective', 'Additional evidence'].includes(
            label,
          ) ||
          anchors(terms.slice(0, terms.indexOf(pair[0]) + 1)).every(
            (t) => overlap([t], c.source.label + ' ' + c.text).length,
          ) ||
          /no significant|no difference|no measurable|inconclusive/i.test(c.text)) &&
        (!pair ||
          !findings.length ||
          c.hits.includes(pair[0]) ||
          (overlap([pair[0]], c.source.label).length && c.hits.includes(outcomeKey(pair))) ||
          /no significant|no difference|no measurable|inconclusive/i.test(c.text)) &&
        !findings.some((f) => f.index === c.index || f.text === c.text),
    )
    if (best) {
      const setting = Array.from(segments.segment(best.source.text), (s) => s.segment.trim()).find(
        (t) =>
          t !== best.text &&
          t.length < 300 &&
          /\b(case study|study area|simulated|using data from|sample of|data collected|survey of|participants|over a period)\b/i.test(
            t,
          ) &&
          /[.!?]$/.test(t),
      )
      findings.push({ ...best, label, setting, projected: scenario.test(best.text) })
    }
    return best
  }
  const economic = cost.test(plan.search)
  const unbounded = absolute.test(plan.search)
  const green = /\b(clean|renewable|sustainable|emissions?|carbon)\b/i.test(plan.search)
  const power = powerQuestion(plan.search)
  const resource =
    power && add('Resource potential', (c) => potential.test(c.text) && quantity.test(c.text))
  const pairedCost =
    power &&
    economic &&
    add(
      'Electricity cost per unit',
      (c) => delivered.test(c.text) && priceRate.test(c.text) && chartFor([c]).rows?.length === 2,
    )
  const unitCost =
    pairedCost ||
    (power &&
      economic &&
      add(
        'Electricity cost per unit',
        (c) => delivered.test(c.text) && priceRate.test(c.text) && /\d/.test(c.text),
      ))
  const storage =
    power &&
    add(
      'Reliability and storage',
      (c) => balancing.test(c.text) && quantity.test(c.text) && !priceRate.test(c.text),
    )
  const costBasis =
    power &&
    economic &&
    !unitCost &&
    add(
      'What the cost includes',
      (c) =>
        price.test(c.source.label) &&
        /\b(wholesale costs include|costs? of electricity|levelized cost|electricity prices are|operating costs)\b/i.test(
          c.text,
        ),
    )
  const constraint =
    power &&
    !storage &&
    add(
      'Supply and demand',
      (c) =>
        c.source.kind === 'Encyclopedia introduction' &&
        balancing.test(c.text) &&
        /\b(demand|supply|generation|variability|intermittent|shortage)\b/i.test(c.text),
    )
  const primary =
    resource ||
    unitCost ||
    storage ||
    costBasis ||
    constraint ||
    add('Key finding', endpoints) ||
    add('Key finding', namedEffect) ||
    add(
      'Key finding',
      (c) => asksChange(plan.search) && observedTrend.test(c.text) && !scenario.test(c.text),
    ) ||
    add(
      'Key finding',
      (c) =>
        c.hits.length &&
        !designOnly.test(c.text) &&
        (outcome.test(c.text) || measured.test(c.text) || observedTrend.test(c.text)),
    ) ||
    add(
      'Explanation',
      (c) =>
        c.hits.length &&
        /\b(?:because|due to|explains?|describes?|is|are|consists? of|defined as|refers? to)\b/i.test(
          c.text,
        ),
    ) ||
    add('Context', (c) => c.hits.length)
  if (!primary) {
    const first =
      candidates[0] ??
      sources
        .map((source, index) => ({ source, index, text: source.text.trim(), hits: [] }))
        .find((c) => c.text)
    if (!first) return
    findings.push({ ...first, label: 'Background', projected: false })
    return synthesize(
      {
        findings,
        comparison: '',
        takeaway: 'The extracts give background without a direct answer.',
        action: 'Look for an independent test that directly measures the outcome in the question.',
      },
      plan,
      sources,
      question,
    )
  }
  if (economic && !unitCost && !costBasis)
    add(
      'Reported costs',
      (c) => price.test(c.text) && measured.test(c.text) && (!power || delivered.test(c.text)),
    )
  if (unbounded && !resource && !storage)
    add('Scale and availability', (c) => scale.test(c.text) && measured.test(c.text))
  if (green) {
    const impact = add(
      'Environmental impact',
      (c) => emissions.test(c.text) && measured.test(c.text) && (!power || generation.test(c.text)),
    )
    if (power && !impact) add('Emissions', (c) => emissions.test(c.text) && generation.test(c.text))
  }
  add(
    'Limits and exceptions',
    (c) =>
      caveat.test(c.text) &&
      !/^however,? this/i.test(c.text) &&
      (!power || balancing.test(c.text) || price.test(c.text)),
  )
  if (pair) {
    // An abbreviation counts only if this very extract defines it using
    // the requested outcome words. Preserve the original quote.
    const metric = pair.slice(1)
    const initials = metric
      .map((t) => t[0])
      .join('')
      .toUpperCase()
    if (metric.length >= 2 && metric.every((t) => /^[a-z]+$/.test(t))) {
      const definition = new RegExp('\\b' + metric.join('\\s+') + '\\s*\\(' + initials + '\\)', 'i')
      for (let index = 0; index < sources.length; index++) {
        const source = sources[index]
        if (findings.some((f) => f.index === index) || !definition.test(source.text)) continue
        const hit = passages(source, terms).find(
          (p) =>
            words(p.text).includes(initials.toLowerCase()) &&
            measured.test(p.text) &&
            observedTrend.test(p.text) &&
            !proposal.test(p.text),
        )
        if (hit) {
          findings.push({
            ...hit,
            index,
            source,
            label: 'Reported change in ' + metric.join(' ') + ' (' + initials + ')',
            projected: scenario.test(hit.text),
          })
          break
        }
      }
    }
  }
  if (plan.depth === 'deep') {
    if (economic)
      add(
        'Cost under different assumptions',
        (c) => price.test(c.text) && measured.test(c.text) && (!power || delivered.test(c.text)),
      )
    add(
      'Assumptions and scenarios',
      (c) => scenario.test(c.text) && measured.test(c.text) && (!pair || namedEffect(c)),
    )
    add('A second perspective', (c) => caveat.test(c.text))
  }
  const target = plan.depth === 'deep' ? 7 : 4
  while (
    findings.length < target &&
    add('Additional evidence', (c) => c.hits.length && outcome.test(c.text))
  ) {}
  const cite = (f) => '[' + (f.index + 1) + ']'
  const takeaways = []
  if (unbounded)
    takeaways.push(
      power && /\b(unlimited|infinite|limitless)\b/i.test(plan.search)
        ? 'These estimates do not establish an unlimited supply of clean energy.'
        : 'These findings cannot establish that the claim holds in every case.',
    )
  if (resource && storage)
    takeaways.push(
      'Resource potential ' +
        cite(resource) +
        ' and the ability to deliver electricity when demand peaks ' +
        cite(storage) +
        ' are separate tests. A large resource estimate alone cannot guarantee reliable supply.',
    )
  if (unitCost)
    takeaways.push(
      'The cost estimate in ' +
        cite(unitCost) +
        ' applies to the system studied. Affordability elsewhere depends on which storage, delivery and backup costs it includes.',
    )
  if (power && economic && !unitCost) {
    takeaways.push(
      (costBasis ? 'The cost discussion ' + cite(costBasis) + ' provides context. ' : '') +
        'The selected passages lack a comparable electricity cost per kWh or MWh, so affordability remains unresolved.',
    )
  }
  if (constraint && !storage)
    takeaways.push(
      'To assess reliability, test the supply constraints in ' +
        cite(constraint) +
        ' against hourly demand.',
    )
  if (!takeaways.length) {
    const boundary = findings.find((f) => f.label === 'Limits and exceptions')
    if (primary.label === 'Context')
      takeaways.push(
        'The sources give background, but the selected passages leave the question open.',
      )
    else if (boundary)
      takeaways.push(
        'Read the finding in ' +
          cite(primary) +
          ' alongside the qualification in ' +
          cite(boundary) +
          '. The studies may cover different conditions.',
      )
  }
  const dimensions = [
    [price, 'cost'],
    [scale, 'capacity and availability'],
    [environment, 'environmental impact'],
    [/\b(risk|adverse|harm|safety|hazard)\w*\b/i, 'risk'],
    [/\b(efficien\w+|performance|accuracy)\b/i, 'performance'],
    [/\b(time|duration|years?|months?|long.term)\b/i, 'time frame'],
  ]
    .filter(([pattern]) => power || pattern.test(plan.search))
    .map(([pattern, label]) => ({
      label,
      refs: findings.filter((f) => pattern.test(f.text)).map((f) => f.index + 1),
    }))
    .filter((x) => x.refs.length >= 2)
    .slice(0, 1)
  const comparison = dimensions
    .map(
      (d) =>
        'Sources ' +
        new Intl.ListFormat('en').format(d.refs.map((i) => '[' + i + ']')) +
        ' discuss ' +
        d.label +
        '. Compare their assumptions before combining estimates.',
    )
    .join(' ')
  const gaps = []
  if (unbounded && power)
    gaps.push(
      'Specify a region and yearly demand, then test hourly supply through the worst low-output period.',
    )
  if (economic)
    gaps.push(
      'Compare the full cost per unit against the same alternative, in the same year and currency.',
    )
  if (green && power)
    gaps.push(
      'Check whether the estimates include production, operation and disposal under the same assumptions.',
    )
  if (!gaps.length)
    gaps.push(
      /\b(why|caus\w+|effect\w*|impact\w*)\b/.test(plan.search)
        ? 'Compare groups with the same starting conditions. Check whether another change could explain the result.'
        : 'Check whether the sources use the same definitions, population and time period before applying the findings to your question.',
    )
  return synthesize(
    { findings, takeaway: takeaways.join(' '), comparison, action: gaps.join(' ') },
    plan,
    sources,
    question,
  )
}

export {
  words,
  measured,
  caveat,
  cost,
  environment,
  price,
  quantity,
  priceRate,
  delivered,
  potential,
  balancing,
  electricity,
  powerQuestion,
  generation,
  absolute,
  singular,
  relationship,
  overlap,
  passages,
}

// Keep magnitudes with their original words. A change chart requires both
// endpoints, the same unit and a change verb in one sentence in one source.
const value =
  /(?<![\w.,−–+$€£-])(?:(?:USD|EUR|GBP|US\$|[$€£])\s*)?\d+(?:,\d{3})*(?:\.\d+)?\s*(?:%|°\s?[CF]\b|(?:USD|EUR|GBP)\b(?:\s*(?:per|\/)\s*[kM]Wh)?|(?:per|\/)\s*(?:[kM]Wh|(?:kilo|mega)watt[ -]hour)\b|[kmgpt]?wh?\b(?:\s*[-−]1)?|[kcm]?m\b|[mµ]?g\/m[³3]|[mk]?g\b|million\b|billion\b|hours?\b|minutes?\b|days?\b|times\b)/gi

function chartFor(findings) {
  const figures = []
  for (const f of findings) {
    const numbers = [...f.text.matchAll(value)]
    if (!numbers.length) continue
    // A prefix such as "0.96 Mg" may actually be a flux or rate. Leave
    // complex units and magnitudes in the sentence with their denominator.
    if (
      numbers.some(
        (n) =>
          /(?:million|billion|[mk]?g)$/i.test(n[0]) ||
          /^\s*(?:\/|per\b|[⁻−]1)/i.test(f.text.slice(n.index + n[0].length)),
      )
    )
      continue
    const first = numbers[0]
    const qualifier =
      f.text
        .slice(0, first.index)
        .match(
          /(?:[<>≤≥≈]|(?:below|above|over|under|up to|at least|less than|more than|about|nearly|approximately)\s+)\s*$/i,
        )?.[0] || ''
    // Don't detach a context-free value from a range or a list of unlike metrics.
    if (numbers.length === 1 || /(?:\/|per)\s*(?:[km]wh|kilowatt)/i.test(first[0])) {
      figures.push({
        index: f.index,
        label: f.label,
        number: qualifier + first[0],
        projected: f.projected,
      })
    }
    if (numbers.length !== 2 || qualifier) continue
    const [a, b] = numbers
    const prefix = f.text.slice(0, a.index)
    const between = f.text.slice(a.index + a[0].length, b.index)
    const suffix = f.text.slice(b.index + b[0].length)
    const unit = (n) => n[0].replace(/[\d,.\s]+/g, '')
    if (unit(a) !== unit(b) || /°/.test(unit(a))) continue
    const change =
      /\b(?:increased|decreased|fell|rose|declined|grew|changed|dropped|reduced|improved|went|rising|falling)\b[^.!?]{0,60}\bfrom\s*$/i.test(
        prefix,
      ) && /^\s+to\s+$/i.test(between)
    const one = between.match(
      /^\s+(?:for|in)\s+([\p{L}\d -]{1,36})\s+(?:and|vs\.?|versus|compared with)\s+$/iu,
    )
    const two = suffix.match(/^\s+(?:for|in)\s+([\p{L}\d -]{1,36})(?=[.,;)]|$)/iu)
    if (!change && !(one && two)) continue
    const rows = numbers.map((n, i) => ({
      name: change ? ['Start', 'End'][i] : [one, two][i][1],
      label: n[0],
      amount: Number(n[0].replace(/,/g, '').match(/\d+(?:\.\d+)?/)[0]),
    }))
    if (rows.every((r) => Number.isFinite(r.amount)) && Math.max(...rows.map((r) => r.amount)) > 0)
      return { rows, change, index: f.index, text: f.text, projected: f.projected }
  }
  return { figures: figures.slice(0, 3) }
}

// A finding may describe how the outcome affects the subject. Only summarize
// direction when the entire named subject precedes an explicit relation and
// the outcome immediately follows it. Otherwise keep the author's wording.
function direction(f, subject, target) {
  if (
    f.projected ||
    /\b(?:not|no|never|without|may|might|uncertain|whether|lack\w*|however|but|except|unless|if|neither|unlikely)\b/i.test(
      f.text,
    )
  )
    return
  const text = words(f.text.replace(/^(?:In|Across|Among|During) [\p{L} -]{1,50},\s+/iu, '')).join(
    ' ',
  )
  const start = text.indexOf(subject + ' ')
  if (
    start < 0 ||
    !/^(?:(?:we|researchers|the authors) found (?:that )?|(?:the )?(?:study|results) (?:showed|found) (?:that )?)?$/.test(
      text.slice(0, start),
    )
  )
    return
  const after = text.slice(start + subject.length + 1)
  const relation = after.match(
    /^(?:(?:were|are|was|is|have been|had been) (?:associated|linked|correlated) with |led to |resulted in )?(?:significantly |substantially |slightly )?(lower|higher|reduced?|increased?|decreased?|raised?|less|greater) (.+)$/,
  )
  if (!relation) return
  const [, verb, object] = relation
  const matches =
    object === target ||
    (object.startsWith(target + ' ') &&
      /^(?:in|on|at|during|among|by|than|compared|across|for|under|over)\b/.test(
        object.slice(target.length + 1),
      ))
  if (!matches) return
  return /^(?:lower|reduce|decrease|less)/.test(verb) ? 'lower' : 'higher'
}
function relationshipAnswer(findings, pair, query) {
  if (!pair) return
  const parts = query.split(
    /\s+(?:affected|influenced|reduced|improved|affect|change|influence|increase|decrease|lower|raise|reduce|improve|cause|prevent)s?\s+/i,
  )
  if (parts.length !== 2) return
  const rows = findings
    .map((f) => ({ ref: '[' + (f.index + 1) + ']', trend: direction(f, parts[0], parts[1]) }))
    .filter((f) => f.trend)
  if (!rows.length) return
  const refs = rows.map((r) => r.ref).join(', ')
  if (rows.some((r) => r.trend !== rows[0].trend))
    return (
      'The studies point in different directions for ' +
      parts[1] +
      '. The available evidence does not support a consistent effect of ' +
      parts[0] +
      '. ' +
      refs
    )
  return (
    'The findings link ' +
    parts[0] +
    ' with ' +
    rows[0].trend +
    ' ' +
    parts[1] +
    ' in the settings studied. ' +
    refs
  )
}

function conclusion(focus, query, chart, counter) {
  const cite = ' [' + (focus.index + 1) + ']'
  const text = focus.text
  const terms = words(query),
    pair = relationship(terms)
  if (chart.rows && chart.change && chart.index === focus.index) {
    const [a, b] = chart.rows
    const direction =
      a.amount === b.amount ? 'remains at' : a.amount > b.amount ? 'falls to' : 'rises to'
    return (
      (chart.projected
        ? 'In the projection, the reported value '
        : 'In this comparison, the reported value ') +
      direction +
      ' ' +
      b.label +
      ' from ' +
      a.label +
      '.' +
      cite
    )
  }
  if (counter && pair) return 'The evidence is mixed. ' + text + cite
  const fact = text.replace(
    /^(?:(?:our|the|these) )?(?:(?:study |field measurement )?results|findings|we) (?:show(?:ed)?|suggest(?:ed)?|found|find|demonstrate)(?: that)?\s+/i,
    '',
  )
  if (
    fact !== text &&
    !/suggest/i.test(text.slice(0, text.length - fact.length)) &&
    !/^[a-z]\)/i.test(fact)
  ) {
    return (
      (focus.projected ? 'Under the modeled conditions, ' : 'The study reports that ') + fact + cite
    )
  }
  return (
    (focus.projected
      ? 'Under the conditions modeled, the source reports '
      : 'The clearest finding is ') +
    '“' +
    text +
    '”' +
    cite
  )
}

// Treat the graph as an index into the extracts, never as a vote on truth.
function coverageFor(query, sources) {
  const focus = words(query).filter(
    (t) =>
      t.length > 1 &&
      !/^(?:research|about|between|explain|effects?|impact|compare|relationship|difference|affect|what|how)$/.test(
        t,
      ),
  )
  const dimensions = powerQuestion(query)
    ? [
        ['Supply', scale],
        ['Cost', cost],
        ['Reliability', balancing],
        ['Emissions', emissions],
      ]
    : focus.slice(0, 6).map((t) => [t, { test: (text) => overlap([t], text).length > 0 }])
  return dimensions.map(([label, match]) => ({
    label,
    refs: sources.flatMap((s, i) => (match.test(s.text) ? [i + 1] : [])),
  }))
}

export function datedScope(question, terms) {
  const years = [...new Set(question.match(/\b(?:19|20)\d{2}\b/g) || [])]
  // Use only terms already visible in the approved query. A matching year
  // and outcome from a different named subject cannot answer the question.
  const names = years.length
    ? [
        ...new Set(
          (question.replace(/\bU\.?S\b\.?/g, 'USA').match(/\b[A-Z][a-zA-Z]{1,}\b/g) || [])
            .map((t) => t.toLowerCase())
            .filter(
              (t) =>
                terms.includes(t) &&
                !/^(?:january|february|march|april|may|june|july|august|september|october|november|december)$/.test(
                  t,
                ),
            ),
        ),
      ]
    : []
  return { years, names }
}

function synthesize(brief, plan, sources, question) {
  const { findings } = brief
  const query = plan.search,
    terms = words(query),
    pair = relationship(terms)
  const primary = findings[0],
    cite = (f) => '[' + (f.index + 1) + ']'
  const limitation = findings.find((f) => f.label === 'Limits and exceptions')
  const open = /^(?:Background|Context)$/.test(primary.label)
  // Search snippets and publication years are not observations of a period.
  // Check the extracts themselves before proposing a dated comparison.
  const { years, names } = datedScope(question || query, terms)
  const required = [
    ...years,
    ...names.filter((t) => !anchors(terms).includes(t) || pair || powerQuestion(query)),
    ...(terms.length >= 4 && !pair && !powerQuestion(query) ? anchors(terms) : []),
  ]
  const absent = required.filter((t) => !sources.some((s) => overlap([t], s.text).length))
  const disconnected =
    years.length &&
    !findings.some(
      (f) =>
        years.every((y) => overlap([y], f.text).length) &&
        (!names.length || overlap(names, f.source.text).length),
    )
  if (absent.length || disconnected) {
    const missing = absent.length ? absent : years
    return {
      ...brief,
      question: question || query,
      sources,
      depth: plan.depth,
      answer:
        'The extracts do not establish this comparison. ' +
        (absent.length
          ? 'The text does not mention '
          : 'No selected finding connects the requested subject to ') +
        missing.join(', ') +
        '.',
      findings: [],
      comparison: '',
      takeaway: '',
      measurements: { figures: [] },
      coverage: coverageFor(query, sources),
      paragraphs: [
        'The records below are leads only. A publication date or a matching title does not verify an observation.',
      ],
      checks: [
        'Look for a primary record that measures the requested outcome on the same basis across both settings.',
      ],
      action: 'Check the original tables for ' + missing.join(', ') + '.',
      abstracts: sources.filter((s) => s.kind === 'Research abstract').length,
    }
  }
  const comparison = explicitComparison(question)
  const unmatched = comparison && (open || !comparison.direct(primary.text))
  const unmeasured =
    unmatched ||
    (asksChange(query) && !findings.some((f) => observedTrend.test(f.text) && !f.projected)) ||
    (pair &&
      /\bhow (?:much|many)\b/i.test(question || query) &&
      !findings.some(
        (f) =>
          quantified(f.text, pair) &&
          (f.hits.includes(pair[0]) ||
            overlap([pair[0], outcomeKey(pair)], f.source.label).length === 2),
      ))
  if (unmeasured)
    return {
      ...brief,
      question: question || query,
      sources,
      depth: plan.depth,
      answer: unmatched
        ? 'I could not verify both alternatives and the requested measures in one comparison. Check the original tables for matching groups and units.'
        : asksChange(query)
          ? 'The selected passages do not establish a change over time.'
          : 'The selected passages do not establish how large the requested effect is.',
      findings: [],
      comparison: '',
      takeaway: '',
      measurements: { figures: [] },
      coverage: coverageFor(query, sources),
      leads: unmatched ? comparison.leads(sources) : [],
      paragraphs: unmatched
        ? [
            'Related results can use different baselines or report only part of the comparison. Read each in its original context before using its figures.',
          ]
        : [
            'A matching subject alone cannot establish a measured change. The extracts remain available for inspection.',
          ],
      action: 'Find observations with a baseline, a comparison and units for the same outcome.',
      checks: [
        'Check whether the source measures the requested outcome or instead treats it as an input.',
      ],
      abstracts: sources.filter((s) => s.kind === 'Research abstract').length,
    }
  const measurements = open
    ? { figures: [] }
    : chartFor(pair || years.length ? [primary] : findings)
  const coverage = coverageFor(query, sources)
  const abstracts = sources.filter((s) => s.kind === 'Research abstract').length
  const power = powerQuestion(query)
  const priceFinding = findings.find((f) => f.label === 'Electricity cost per unit')
  const quotedPrice =
    priceFinding &&
    measurements.figures?.find(
      (x) =>
        x.index === priceFinding.index &&
        /(?:per|\/)\s*(?:[km]wh|kilowatt|megawatt)/i.test(x.number),
    )
  const storage = findings.find(
    (f) => f.label === 'Reliability and storage' || f.label === 'Supply and demand',
  )
  const direct =
    pair && findings.find((f) => f.hits.includes(pair[0]) && f.hits.includes(outcomeKey(pair)))
  const focus =
    primary.label === 'Key finding' && !proposal.test(primary.text) ? primary : direct || primary
  const counter =
    direct &&
    !/no significant|no difference|no measurable|inconclusive/i.test(focus.text) &&
    findings.find(
      (f) =>
        f.index !== focus.index &&
        f.hits.includes(outcomeKey(pair)) &&
        /\b(?:no significant|did not (?:change|increase|decrease|affect|reduce|find)|no evidence|no measurable|no difference|inconclusive)\b/i.test(
          f.text,
        ),
    )
  const specific = question || query
  const outline =
    years.length >= 2 || asksChange(query)
      ? {
          test: 'Compare observations of the same measure and population at two dates.',
          challenge:
            'Check whether a change in coverage or definitions could explain the difference.',
        }
      : researchOutline(specific)
  const paragraphs = []
  let answer
  if (power && absolute.test(query) && /\b(unlimited|infinite|limitless)\b/i.test(query)) {
    answer = cost.test(query)
      ? 'The evidence does not support a promise of unlimited clean energy at an affordable price.'
      : 'The available estimates cannot establish an unlimited supply of clean energy.'
    if (storage)
      paragraphs.push(
        'The practical limit is delivery when demand peaks. The storage evidence in ' +
          cite(storage) +
          ' addresses the gap between generation and use. An estimate of annual energy alone cannot show that the system can meet demand every hour.',
      )
    if (
      priceFinding &&
      measurements.rows &&
      !measurements.change &&
      measurements.index === priceFinding.index
    ) {
      const [a, b] = measurements.rows
      paragraphs.push(
        (measurements.projected ? 'The model in ' : 'The comparison in ') +
          cite(priceFinding) +
          ' gives ' +
          a.label +
          ' for ' +
          a.name +
          ' and ' +
          b.label +
          ' for ' +
          b.name +
          '. The local conditions matter. Applying either estimate everywhere would hide that difference.',
      )
    } else if (priceFinding)
      paragraphs.push(
        'The unit cost' +
          (quotedPrice ? ' of ' + quotedPrice.number : '') +
          ' in ' +
          cite(priceFinding) +
          ' is one benchmark. A local price depends on what the calculation includes, how much power customers need and how often backup is needed.',
      )
    else
      paragraphs.push(
        'A practical answer depends on two quantities the question leaves open. How much power must be available, and what is the maximum cost per unit delivered? Without both, a low generation cost cannot settle affordability.',
      )
  } else if (open) {
    answer = 'The available material gives background, but leaves the question open.'
    paragraphs.push(
      'The closest passage in ' +
        cite(focus) +
        ' describes the subject without resolving the claim. A stronger test would be the following. ' +
        outline.test,
    )
  } else {
    answer =
      (!counter && relationshipAnswer(findings, pair, query)) ||
      conclusion(focus, query, measurements, counter)
    if (measurements.rows && measurements.change && measurements.index === focus.index)
      paragraphs.push('“' + focus.text + '” ' + cite(focus))
    if (counter)
      paragraphs.push(
        'The result in ' +
          cite(focus) +
          ' needs to be read alongside ' +
          cite(counter) +
          ', which reports a null or uncertain result. The two passages do not justify a single effect size across settings.',
      )
    else if (pair)
      paragraphs.push(
        'Check the setting and comparison in ' +
          cite(focus) +
          '. The passage alone cannot rule out other causes or establish the same effect elsewhere.',
      )
    else if (findings.length > 1) {
      const other = limitation || findings.find((f) => f.index !== focus.index)
      if (other && other.index !== focus.index)
        paragraphs.push(
          (other.projected
            ? 'A scenario gives a second perspective. '
            : 'A second source adds context. ') +
            '“' +
            other.text +
            '” ' +
            cite(other),
        )
    }
  }
  if (
    brief.takeaway &&
    !paragraphs.includes(brief.takeaway) &&
    !open &&
    !(power && absolute.test(query)) &&
    !counter
  )
    paragraphs.push(brief.takeaway)
  if (pair && !focus.hits.includes(outcomeKey(pair)) && quantified(focus.text, pair))
    paragraphs.unshift(
      'This comparison measures a related quantity. It does not directly estimate the requested change against a baseline without the intervention.',
    )
  if (/\b(?:applied to historical|extrapolat\w+|projected annual)\b/i.test(focus.source.text))
    paragraphs.unshift(
      'The source uses estimates or historical inputs. Check which values were measured directly before generalizing.',
    )
  if (sources.length === 1)
    paragraphs.push(
      'Only one source met the search criteria. An independent account could change this conclusion.',
    )
  else if (!abstracts && sources.every((s) => s.kind === 'Encyclopedia introduction'))
    paragraphs.push(
      'The entire selection consists of encyclopedia introductions. Check their underlying studies before using these figures to make a decision.',
    )
  const scenarioRefs = findings.filter((f) => f.projected).map(cite)
  const checks = []
  if (scenarioRefs.length)
    checks.push(
      'Test the assumptions in ' +
        scenarioRefs.join(', ') +
        '. These passages describe possible outcomes. Compare them with observations from the same setting.',
    )
  if (limitation)
    checks.push(
      'Check whether the qualification in ' +
        cite(limitation) +
        ' also applies to the population or period you care about.',
    )
  if (!open && (!power || !absolute.test(query))) checks.push(outline.test)
  if (years.length < 2) checks.push(brief.action)
  else
    checks.push(
      'Check the original values for ' +
        years.join(' and ') +
        '. Recompute the absolute and percentage changes using the starting value as the denominator.',
    )
  if (plan.depth === 'deep') checks.push(outline.challenge)
  return {
    ...brief,
    question: specific,
    depth: plan.depth,
    sources,
    answer,
    paragraphs,
    coverage,
    measurements,
    checks: [...new Set(checks)],
    abstracts,
  }
}

export function displayStory(r, s) {
  if (s?.type === 'matched' && s.comparisons?.length > 2) {
    const rows = s.comparisons.slice(1)
    const split = rows.some((row) => row.delta > 0) && rows.some((row) => row.delta < 0)
    if (
      rows.every((row) => Number.isFinite(row.delta)) &&
      (split || rows.every((row) => row.delta > 0) || rows.every((row) => row.delta < 0)) &&
      (split || Math.sign(s.comparisons[0].delta) === Math.sign(rows[0].delta))
    ) {
      return {
        ...s,
        title: split
          ? 'The differences point in opposite directions.'
          : s.groups[0] +
            (rows[0].delta > 0 ? ' averaged more than ' : ' averaged less than ') +
            s.groups[1] +
            ' in every group.',
        lead:
          s.groups[0] +
          ' minus ' +
          s.groups[1] +
          ' in ' +
          s.unit +
          '. ' +
          rows
            .map(
              (row) => row.name + ' ' + (row.delta > 0 ? '+' : '') + Number(row.delta.toFixed(2)),
            )
            .join(', ') +
          (split ? '. The pooled mean hides this split.' : '.'),
      }
    }
  }
  if (!s || s.brief || s.type !== 'review' || (!r.plan?.search && !s.outline)) return s
  const brief = researchBrief(r)
  if (!brief) return s
  return {
    ...s,
    label: 'Research report · ' + (r.plan.depth === 'focused' ? 'Quick check' : 'Deep dive'),
    title: s.outline ? s.title : r.question,
    lead: brief.answer,
    action: brief.action,
    brief,
  }
}
