import { measure, measurementPlan } from './measurements.js'
import { papers, articles, europe, usable, searchTerms, sourceURL } from './source-search.js'
import { safety } from './safety.js'

import {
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
  outcomeKey,
  anchors,
  datedScope,
  overlap,
  passages,
} from './research-report.js'
export { researchBrief } from './research-report.js'

// Keep the reviewed full query intact. For dated comparisons use
// overlapping concept windows so that time and comparison words can't
// crowd out the measures between them.
function datedConcepts(terms) {
  if (!terms.some((t) => /^(?:19|20)\d{2}$/.test(t))) return null
  const topics = terms.filter(
    (t) =>
      t.length > 1 &&
      !/^(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|much|many|other|all|same|different|from|through|between|before|after|during|over|across|versus|change[ds]?|compare[ds]?|average|more|less|than|first|last|second|half|halves|take|move|direction|periods?|years?|months?|days?|hours?|daily|hourly|weekly|annual|monthly|january|february|march|april|may|june|july|august|september|october|november|december)$/.test(
        t,
      ),
  )
  return topics.length >= 2 ? topics : null
}

// For recovery, try short concept pairs from several parts of the question.
// Never promote a result that lacks a matching passage in the original terms.
function alternatives(terms) {
  const concepts = datedConcepts(terms)
  if (concepts) {
    const dates = terms.filter((t) => /^(?:19|20)\d{2}$/.test(t))
    const windows = [[...concepts.slice(0, 2), ...dates], concepts.slice(-4), concepts.slice(0, 3)]
    for (let i = 2; i < concepts.length - 1; i += 2) windows.push(concepts.slice(i, i + 3))
    windows.push([concepts[0], ...concepts.slice(-2)], concepts.slice(-2))
    return [...new Set(windows.map((row) => [...new Set(row)].join(' ')))]
  }
  const content = terms.filter(
    (t) =>
      !/^(?:research|question|normal|study|explain|impact|affects?|effects?|influence|between|relationship|please|about|better|most|common|new|recent|best|difference|help|understand|affecting)$/i.test(
        t,
      ),
  )
  const concrete = content.filter(
    (t) =>
      t.length > 1 &&
      !/^(?:\d+|much|many|changed?|changes|compare[ds]?|more|less|than|other|take|during|after|before|between|across|versus|average|first|second)$/.test(
        t,
      ),
  )
  const subject = concrete.length ? concrete : terms
  const pair = relationship(terms)
  const pairs = [
    ...(pair
      ? [
          [anchors(terms)[0] || terms[0], ...pair],
          [anchors(terms)[0] || terms[0], ...pair.map(singular)],
          pair,
          pair.map(singular),
        ]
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
  const terms = query.split(' ').filter((t) => !/^(?:much|many)$/.test(t))
  if (!terms.length) terms.push(query)
  const original = terms.slice()
  const concepts = datedConcepts(terms)
  if (concepts) terms.splice(0, terms.length, ...concepts)
  const topic =
    terms.length > 4
      ? [...terms.slice(0, 2), ...terms.slice(-2)].join(' ')
      : terms.slice(-3).join(' ')
  const pair = relationship(terms)
  const focus = anchors(terms)
  const core = pair
    ? [...new Set([anchors(terms)[0] || terms[0], ...pair])].join(' ')
    : terms.length > 4
      ? [
          ...new Set([
            ...focus,
            ...terms.filter((t) => !/^\d+$/.test(t) && t.length > 1).slice(-2),
          ]),
        ].join(' ')
      : terms.slice(-2).join(' ')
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
    [
      'Check trade-offs',
      core + (green && powerQuestion(query) ? ' life cycle emissions' : ' risks benefits'),
    ],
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
  if (!encyclopedia.length && terms.length > 3 && focus.length === 2) {
    // Search unadorned concepts as well as the full question and review phrases.
    questions[2][1] = pair ? core : focus.join(' ')
    questions[4][1] = [...new Set([...focus, ...terms.slice(2, 4)])].join(' ')
  }
  const broaden = encyclopedia.length
    ? [
        'renewable electricity cost',
        'renewable energy technical potential',
        'electricity generation costs storage',
        'renewable electricity demand',
        'renewable energy emissions',
        ...alternatives(original),
      ]
    : alternatives(original)
  return questions.slice(0, depth === 'focused' ? 8 : 16).map(([task, phrase], i) => ({
    task,
    phrase,
    articleQuery: encyclopedia[i] || (i > 0 && i <= broaden.length ? broaden[i - 1] : phrase),
    alternative: broaden[i % broaden.length],
    at: i * 20000,
    wiki: i === 0 || i === 3 || i === 8,
  }))
}

// Rank evidence, not just titles. Retain original sentences (including qualifiers).
function candidate(source, terms) {
  if (!usable(source) || safety(source)) return
  // Parenthetical citations and supplier addresses cannot establish
  // the setting of an experiment.
  const hits = overlap(terms, source.text.replace(/\([^()]{0,150},[^()]{0,150}\)/g, ' '))
  const title = overlap(terms, source.label)
  const coverage = new Set([...title, ...hits])
  const pair = relationship(terms)
  const focus = datedConcepts(terms) || terms
  if (pair) {
    const subject = terms.slice(0, terms.indexOf(pair[0]) + 1)
    if (
      !coverage.has(pair[0]) ||
      !coverage.has(outcomeKey(pair)) ||
      !anchors(subject).every((t) => coverage.has(t))
    )
      return
  }
  const power = powerQuestion(terms.join(' '))
  if (!pair && !power && terms.length >= 4 && !anchors(focus).every((t) => coverage.has(t))) return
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
  { request = fetch, now = () => performance.now(), wait = pause, cache, lookupData } = {},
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
  const dataset = depth === 'deep' && lookupData && measurementPlan(query)
  let observations = 0
  const pending = dataset
    ? lookupData(query, signal)
        .then((result) => {
          const computed = measure(query, result.sources)
          if (computed.count !== result.checked || safety(result.sources))
            throw Error('Invalid data')
          observations = result.checked
          return result
        })
        .catch(() => {
          observations = null
          return null
        })
    : null
  if (dataset) {
    const notify = update
    update = (step) => notify({ ...step, dataset: dataset.publisher, observations })
  }
  const start = now(),
    terms = words(query),
    { years, names } = datedScope(question, terms),
    measures = (datedConcepts(terms) || terms).filter(
      (t) => !names.includes(t) && !/^\d+$/.test(t),
    ),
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
  const providersByName = new Map([
    [papers, 'OpenAlex'],
    [articles, 'Wikipedia'],
    [europe, 'Europe PMC'],
  ])
  const paused = () => [...limited].map((lookup) => providersByName.get(lookup))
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
      // A year in the catalog metadata is not an observation. Keep
      // annual records separately so the final synthesis can check both.
      if (
        years.length &&
        (!overlap(years, source.text).length ||
          (names.length && !overlap(names, source.text).length))
      )
        continue
      if (
        years.length &&
        measures.length &&
        overlap(measures, source.text + ' ' + source.label).length <
          Math.ceil(measures.length * 0.6)
      )
        continue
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
  if (pending) {
    const result = await pending
    signal.throwIfAborted()
    if (result)
      return {
        query,
        sources: result.sources,
        observations: true,
        cached: result.cached,
        checked: checked + result.checked,
        failed,
        paused: paused(),
        requests: result.requests,
        bytes: result.bytes,
      }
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
  return {
    query,
    sources,
    reused,
    dataGap: dataset?.publisher,
    unavailable: failed > 0,
    checked,
    failed,
    paused: paused(),
  }
}
