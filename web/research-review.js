import { papers, articles, europe, usable, searchTerms, sourceURL } from './source-search.js'
import { safety } from './safety.js'

const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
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
const priceRate = /(?:[0-9]|usd|eur|[$€£]).{0,24}(?:per|\/)\s*[km]wh\b/i
const delivered =
  /\b(lcoe|leveli[sz]ed|system cost[s]?|cost of electricity|electricity price[s]?)\b/i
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
const singular = (term) => term.replace(/([a-z]{3,}[^siu])s$/, '$1')
function relationship(terms) {
  const at = terms.findLastIndex((term) =>
    /^(?:affect|change|influence|increase|decrease|lower|raise|reduce|improve|cause|prevent|versus|vs)s?$/.test(
      term,
    ),
  )
  if (at < 1 || at >= terms.length - 1) return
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

// For recovery, try short concept pairs from several parts of the question.
// Never promote a result that lacks a matching passage in the original terms.
function alternatives(terms) {
  const content = terms.filter(
    (t) =>
      !/^(?:research|question|normal|study|explain|impact|affects?|effects?|influence|between|relationship|please|about|better|most|common|new|recent|best|difference|help|understand|affecting)$/i.test(
        t,
      ),
  )
  const subject = content.length ? content : terms
  const pair = relationship(terms)
  const pairs = [
    ...(pair
      ? [[terms[0], ...pair], [terms[0], ...pair.map(singular)], pair, pair.map(singular)]
      : []),
    subject.slice(-2),
    subject.slice(0, 2),
    subject.slice(-3),
    [subject[0], subject.at(-1)],
    subject.slice(1, 3),
  ]
  return [...new Set(pairs.map((a) => [...new Set(a)].join(' ')).filter(Boolean))]
}

// Every outgoing phrase is determined before the first request. Never turn retrieved
// text, user files or a URL embedded in an abstract into a follow-up query.
export function researchPlan(query, depth) {
  const terms = query.split(' ')
  const topic =
    terms.length > 4
      ? [...terms.slice(0, 2), ...terms.slice(-2)].join(' ')
      : terms.slice(-3).join(' ')
  const core =
    terms.length > 4 ? [terms[0], ...terms.slice(-2)].join(' ') : terms.slice(-2).join(' ')
  const first = terms.slice(0, 3).join(' ')
  const economic = cost.test(query)
  const extent = /\b(unlimited|infinite|scal\w+|enough|possible|potential|capacity)\b/i.test(query)
  const green = /\b(clean|renewable|sustainable|emissions?|carbon)\b/i.test(query)
  const questions = [
    ['Search the full question', query],
    ['Find research reviews', topic + ' review'],
    ['Check measured outcomes', core + ' empirical results'],
    ['Compare alternatives', core + (economic ? ' cost comparison' : ' comparative study')],
    [
      'Check the scale of the effect',
      core + (extent ? ' technical potential demand' : ' effect size'),
    ],
    ['Look for constraints', core + ' limitations'],
    [
      'Test a different explanation',
      [first, terms.length > 3 && terms.at(-1), 'evidence'].filter(Boolean).join(' '),
    ],
    ['Check trade-offs', core + (green ? ' life cycle emissions' : ' risks benefits')],
    ['Compare across settings', topic + ' case studies'],
    ['Look for repeated findings', core + ' meta analysis'],
    ['Check changes over time', core + ' longitudinal trends'],
    ['Check assumptions', core + ' sensitivity analysis'],
    [
      'Examine implementation',
      core + (economic ? ' total system costs' : ' implementation challenges'),
    ],
    ['Look for exceptions', topic + ' barriers'],
    ['Check independent estimates', core + (extent ? ' resource constraints' : ' replication')],
    ['Check uncertainty', core + ' uncertainty'],
  ]
  // Broad clean-energy searches often retrieve development goals. Pair these
  // with direct measures of resource potential, delivered cost and variability.
  let encyclopedia = []
  if (powerQuestion(query) && (economic || extent)) {
    // Use shorter, subject-oriented searches for encyclopedia introductions.
    encyclopedia = [
      query,
      'renewable electricity',
      'renewable energy potential',
      'cost of electricity by source',
      'grid energy storage',
      'variable renewable energy',
      'levelized cost of electricity',
      'life cycle greenhouse gas emissions of energy sources',
      '100% renewable energy',
      'demand response',
      'electricity transmission',
      'capacity factor',
      'low carbon electricity',
      'seasonal energy storage',
      'energy return on investment',
      'renewable energy commercialization',
    ]
    questions[2] = [
      'Estimate resource potential',
      'renewable energy technical potential electricity demand',
    ]
    questions[3] = ['Compare costs per unit', 'renewable electricity cost per MWh']
    questions[4] = ['Check supply during shortages', 'renewable electricity system costs storage']
    questions[5] = ['Look for seasonal limits', 'renewable electricity seasonal storage limits']
    questions[6] = [
      'Check electricity generation costs',
      'renewable energy cost electricity generation',
    ]
    questions[7] = ['Compare life-cycle emissions', 'renewable electricity life cycle emissions']
    questions[9] = ['Check grid integration', 'renewable electricity variability grid integration']
    questions[10] = ['Check transmission costs', 'renewable power transmission costs']
    questions[12] = ['Check the cost of reliable supply', 'low carbon electricity firm capacity']
  }
  const broaden = encyclopedia.length
    ? [
        'renewable electricity cost',
        'renewable energy technical potential',
        'electricity generation costs storage',
        'renewable electricity demand',
        'renewable energy emissions',
        ...alternatives(terms),
      ]
    : alternatives(terms)
  return questions.slice(0, depth === 'focused' ? 8 : 16).map(([task, phrase], i) => ({
    task,
    phrase,
    articleQuery: encyclopedia[i] || (i > 0 && i <= broaden.length ? broaden[i - 1] : phrase),
    alternative: broaden[i % broaden.length],
    at: i * 20000,
    wiki: i === 0 || i === 3 || i === 8,
  }))
}

const overlap = (terms, text) => {
  const tokens = new Set(words(text).map(singular))
  return terms.filter((t) => tokens.has(singular(t)))
}
const segments = new Intl.Segmenter('en', { granularity: 'sentence' })
function passages(source, terms) {
  const query = terms.join(' ')
  const power = powerQuestion(query)
  const pair = relationship(terms)
  return Array.from(segments.segment(source.text), ({ segment }) => segment.trim())
    .filter((text) => text.length >= 36 && text.length <= 440 && /[.!?][”"’)]?$/.test(text))
    .map((text) => {
      const hits = overlap(terms, text)
      const score =
        Math.min(hits.length, 3) * 2 +
        (pair && hits.includes(pair[0]) && pair.slice(1).some((term) => hits.includes(term))
          ? 14
          : 0) +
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

// Rank evidence, not just titles. Retain original sentences (including qualifiers).
function candidate(source, terms) {
  if (!usable(source) || safety(source)) return
  const hits = overlap(terms, source.text)
  const title = overlap(terms, source.label)
  const coverage = new Set([...title, ...hits])
  const pair = relationship(terms)
  if (pair && (!coverage.has(pair[0]) || !pair.slice(1).some((term) => coverage.has(term)))) return
  const power = powerQuestion(terms.join(' '))
  const encyclopedia = source.kind === 'Encyclopedia introduction'
  const direct = generation.test(source.label) || /clean energy/i.test(source.label)
  if (
    !encyclopedia &&
    power &&
    (absolute.test(terms.join(' ')) || cost.test(terms.join(' '))) &&
    ![
      electricity,
      price,
      balancing,
      potential,
      quantity,
      /\b(?:capacity|power supply|energy supply)\b/i,
    ].some((pattern) => pattern.test(source.text))
  )
    return
  // A passing mention in an unrelated introduction can outweigh a short
  // definition. Require a title match or a direct connection to the subject.
  if (
    encyclopedia &&
    !title.length &&
    !(power && direct) &&
    hits.length < Math.min(3, terms.length)
  )
    return
  if (
    encyclopedia &&
    power &&
    (absolute.test(terms.join(' ')) || cost.test(terms.join(' '))) &&
    !direct &&
    !balancing.test(source.label)
  )
    return
  const related =
    power &&
    electricity.test(source.text) &&
    (direct || /renewable|low.carbon|clean energy/i.test(source.label))
  const specific = title.some(
    (t) =>
      t.length >= 7 &&
      hits.includes(t) &&
      !/^(research|question|relationship|between|effects|different|important|possible|information|common|current|history)$/.test(
        t,
      ),
  )
  if (!hits.length || (coverage.size < Math.min(2, terms.length) && !related && !specific)) return
  const details = passages(source, terms)
  const best = details.find((row) => row.hits.length || (power && generation.test(row.text)))
  if (!best) return
  const year = Number(source.locator.match(/\((\d{4})\)/)?.[1])
  const score =
    best.score +
    Math.min(3, coverage.size) +
    Math.min(2, title.length) +
    (power &&
    encyclopedia &&
    /^(cost of electricity|levelized cost|electricity pricing|grid energy storage|variable renewable energy|low.carbon electricity|life.cycle greenhouse)/i.test(
      source.label,
    )
      ? 7
      : 0) +
    (power && potential.test(source.label) ? 8 : 0) +
    (power && balancing.test(source.label) ? 3 : 0) +
    (source.kind === 'Research abstract' ? 4 : 0) +
    (year >= 2020 ? 2 : 0)
  const aspects = []
  if (power) {
    if (potential.test(source.text) && quantity.test(source.text)) aspects.push('scale')
    if (
      (!encyclopedia && priceRate.test(source.text) && delivered.test(source.text)) ||
      (encyclopedia && price.test(source.label))
    )
      aspects.push('price')
    if (
      (balancing.test(source.text) && quantity.test(source.text)) ||
      (encyclopedia && balancing.test(source.label))
    )
      aspects.push('balance')
    if (environment.test(source.label) && (encyclopedia || measured.test(source.text)))
      aspects.push('emissions')
  }
  return { source, score, coverage, aspects, limitation: caveat.test(source.text) }
}

function shortlist(pool, terms, limit) {
  const remaining = [...pool]
  const seen = new Set(),
    selected = []
  while (remaining.length && selected.length < limit) {
    const bonus = (item) =>
      terms.filter((t) => !seen.has(t) && item.coverage.has(t)).length * 2 +
      (item.aspects.some((a) => !selected.some((x) => x.aspects.includes(a))) ? 12 : 0) +
      (item.limitation && !selected.some((x) => x.limitation) ? 4 : 0)
    remaining.sort((a, b) => b.score + bonus(b) - a.score - bonus(a))
    const item = remaining.shift()
    for (const t of item.coverage) seen.add(t)
    selected.push(item)
  }
  return selected.map((item) => item.source)
}

function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    function stop() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', stop, { once: true })
  })
}

// Space catalogue requests across the review window. A slow response consumes
// part of its slot. No waiting after the last search, or after complete outage.
export async function investigate(
  question,
  depth,
  signal,
  update,
  { request = fetch, now = () => performance.now(), wait = pause, cache } = {},
) {
  const query = searchTerms(question)
  if (!query || safety(question)) return { sources: [], paused: [], checked: 0, skipped: true }
  const plan = researchPlan(query, depth)
  if (
    plan.some(
      (step) => safety(step.phrase) || safety(step.articleQuery) || safety(step.alternative),
    )
  )
    return { sources: [], paused: [], checked: 0, skipped: true }
  const start = now(),
    terms = words(query),
    seen = new Set(),
    pool = []
  let checked = 0,
    failed = 0,
    sources = []
  const limited = new Set()

  let lastRequest = -Infinity,
    consecutiveOutages = 0
  const tried = new Set()
  if (cache)
    for (const [key, entry] of cache) if (now() - entry.at >= 30 * 60 * 1000) cache.delete(key)
  const stored = cache?.get(query)
  const reusable = stored && now() - stored.at < 30 * 60 * 1000 ? stored.sources : []
  const names = new Map([
    [papers, 'OpenAlex'],
    [articles, 'Wikipedia'],
    [europe, 'Europe PMC'],
  ])
  const paused = () => [...limited].map((lookup) => names.get(lookup))
  const accept = (rows) => {
    for (const source of rows) {
      if (!source) continue
      checked++
      const keys = [
        sourceURL(source.locator),
        words(source.label).join(' '),
        words(source.text).join(' '),
      ]
      const doi = source.locator.match(/ · DOI (\S+)/)?.[1]
      if (doi) keys.push(doi.toLowerCase())
      if (!keys[0] || keys.some((k) => seen.has(k))) continue
      const item = candidate(source, terms)
      if (!item) continue
      keys.forEach((k) => seen.add(k))
      pool.push(item)
    }
  }
  for (const [i, step] of plan.entries()) {
    signal.throwIfAborted()
    const delay =
      (consecutiveOutages ? lastRequest + 2000 : Math.max(start + step.at, lastRequest + 2000)) -
      now()
    if (delay > 0) await wait(delay, signal)
    signal.throwIfAborted()
    lastRequest = now()
    const status = {
      ...step,
      phrase: limited.has(papers) ? step.articleQuery : step.phrase,
      round: i + 1,
      total: plan.length,
      checked,
      matched: pool.length,
      failed,
      paused: paused(),
    }
    if (consecutiveOutages) status.task = 'Reconnect and try broader terms'
    else if (i && !pool.length) status.task = 'Broaden the search'
    update(status)
    const lookup = async (provider, phrase) => {
      if (limited.has(provider)) return
      try {
        return await provider(request, phrase, AbortSignal.any([signal, AbortSignal.timeout(9000)]))
      } catch (error) {
        signal.throwIfAborted()
        failed++
        if (error.status === 429) limited.add(provider)
      }
    }
    const before = pool.length
    const providers = (
      step.wiki || limited.has(papers) || !before ? [papers, articles] : [papers]
    ).filter((x) => !limited.has(x))
    const rows = await Promise.all(
      providers.map((provider) =>
        lookup(provider, provider === articles ? step.articleQuery : step.phrase),
      ),
    )
    signal.throwIfAborted()
    for (const result of rows) if (result) accept(result)
    if (!rows[0] && !providers.includes(articles) && !limited.has(articles)) {
      const fallback = await lookup(articles, step.articleQuery)
      signal.throwIfAborted()
      if (fallback) {
        rows.push(fallback)
        accept(fallback)
      }
    }
    // An empty result and a transient failure both warrant an independent
    // lookup. Never retry a throttled service in the same Exploration.
    if (
      !limited.has(europe) &&
      (!pool.length || limited.has(papers) || !rows.some(Boolean)) &&
      (!tried.has(step.alternative) || consecutiveOutages)
    ) {
      update({ ...status, task: 'Check open research in Europe PMC', phrase: step.alternative })
      const extra = await lookup(europe, step.alternative)
      signal.throwIfAborted()
      if (extra) {
        tried.add(step.alternative)
        rows.push(extra)
        accept(extra)
      }
    }
    consecutiveOutages = rows.some(Boolean) ? 0 : consecutiveOutages + 1
    sources = shortlist(pool, terms, depth === 'focused' ? 6 : 10)
    update({
      ...status,
      checked,
      matched: pool.length,
      failed,
      paused: paused(),
      done: true,
      top: sources[0]?.label,
    })
    if (limited.size === 3 || (!sources.length && consecutiveOutages >= 2)) break
  }
  // Keep only screened public material in this tab, never uploads or private runs.
  const reused = !sources.length && reusable.length > 0
  if (reused) {
    accept(reusable)
    sources = shortlist(pool, terms, depth === 'focused' ? 6 : 10)
  } else if (sources.length && cache) {
    cache.delete(query)
    if (cache.size >= 3) cache.delete(cache.keys().next().value)
    cache.set(query, { at: now(), sources: structuredClone(sources) })
  }
  return { query, sources, reused, unavailable: failed > 0, checked, failed, paused: paused() }
}

// Derive the same brief before publication and on reopening the saved extracts.
// The portable record stays compatible with readers that predate this Web view.
export function researchBrief({ plan, sources }) {
  if (!plan.search || !sources.length) return
  const terms = words(plan.search)
  const pair = relationship(terms)
  const candidates = sources
    .flatMap((source, index) => passages(source, terms).map((row) => ({ ...row, index, source })))
    .filter((row) => !pair || pair.some((term) => row.hits.includes(term)))
    .filter(
      (row) =>
        row.hits.length ||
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
      (c) => match(c) && !findings.some((f) => f.index === c.index || f.text === c.text),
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
  const unitCost =
    power &&
    economic &&
    add(
      'Electricity cost per unit',
      (c) => delivered.test(c.text) && priceRate.test(c.text) && /\d/.test(c.text),
    )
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
    add('Key finding', (c) => c.hits.length && (outcome.test(c.text) || measured.test(c.text))) ||
    add('Context', (c) => c.hits.length)
  if (!primary) return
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
  if (plan.depth === 'deep') {
    if (economic)
      add(
        'Cost under different assumptions',
        (c) => price.test(c.text) && measured.test(c.text) && (!power || delivered.test(c.text)),
      )
    add('Assumptions and scenarios', (c) => scenario.test(c.text) && measured.test(c.text))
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
  if (green)
    gaps.push(
      'Check whether the estimates include production, operation and disposal under the same assumptions.',
    )
  if (!gaps.length)
    gaps.push(
      /\b(why|caus\w+|effect\w*|impact\w*)\b/.test(plan.search)
        ? 'Compare groups with the same starting conditions. Check whether another change could explain the result.'
        : 'Check whether the sources use the same definitions, population and time period before applying the findings to your question.',
    )
  return { findings, takeaway: takeaways.join(' '), comparison, action: gaps.join(' ') }
}
