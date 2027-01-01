import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { routePlan, withDirection } from '../web/guide.js'
import { searchTerms, sourceURL } from '../web/source-search.js'
import { queue } from '../engine/queue.mjs'
import { pack, verify } from '../engine/record.mjs'

const findSources = (question, depth, signal, request) =>
  investigate(question, depth, signal, () => {}, { request, wait: async () => {} })
const question = 'Can we achieve virtually unlimited, physically, affordable clean energy?'
const terms = 'unlimited affordable clean energy'
const signal = new AbortController().signal
const abstract =
  'Clean energy costs differ across regions. The study compares affordable solar power with wind and measures storage costs.'
const positions = Object.create(null)
abstract.split(' ').forEach((word, i) => (positions[word] ??= []).push(i))
const work = {
  id: 'https://openalex.org/W123',
  title: 'Clean energy costs',
  authorships: [{ author: { display_name: 'A. Author' } }],
  publication_year: 2025,
  primary_location: { license: 'cc-by' },
  abstract_inverted_index: positions,
}
const pages = Array.from({ length: 6 }, (_, i) => ({
  title: 'Clean energy technology ' + i,
  lastrevid: 100 + i,
  index: i + 1,
  extract:
    'Clean energy supply is constrained by local conditions and resource availability. Technology ' +
    i +
    ' uses a different clean energy storage method.',
}))
const mock = (url) =>
  Response.json(
    url.hostname === 'api.openalex.org'
      ? {
          results: [
            work,
            work,
            { ...work, id: 'https://openalex.org/W200', primary_location: { license: 'closed' } },
          ],
        }
      : {
          query: {
            pages: [
              ...pages,
              { ...pages[0], title: 'Wrong topic', extract: 'Bicycles and pedestrians '.repeat(8) },
            ],
          },
        },
  )

test('a question alone yields ranked, distinct, inspectable extracts with bounded public terms', async () => {
  assert.equal(searchTerms(question), terms)
  assert.equal(
    routePlan('Find the relationship between rainfall and crop yields', []).method,
    'evidence',
  )
  const requests = []
  const result = await findSources(question, 'focused', signal, (url, options) => {
    requests.push([url, options])
    return mock(url)
  })
  assert.deepEqual(
    requests.slice(0, 2).map(([url]) => url.hostname),
    ['api.openalex.org', 'en.wikipedia.org'],
  )
  for (const [url, options] of requests) {
    const query = url.searchParams.get('search') || url.searchParams.get('gsrsearch')
    assert(researchPlan(terms, 'focused').some((s) => [s.phrase, s.articleQuery].includes(query)))
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.referrerPolicy, 'no-referrer')
  }
  assert.equal(result.sources.length, 6)
  assert.equal(result.sources[0].text, abstract)
  assert.equal(sourceURL(result.sources[0].locator), work.id)
  assert.match(sourceURL(result.sources[1].locator), /oldid=100$/)
  assert.equal(sourceURL('openalex.org/W123@example.org'), undefined)
  assert.equal((await findSources(question, 'deep', signal, mock)).sources.length, 7)
})
test('filter malformed, restricted, irrelevant and duplicate results, retry broad terms and tolerate one provider failing', async () => {
  const calls = []
  const result = await findSources(question, 'deep', signal, (url) => {
    if (url.hostname !== 'api.openalex.org') return Response.json({}, { status: 503 })
    calls.push(url.searchParams.get('search'))
    return Response.json({
      results:
        calls.length === 1
          ? [
              { ...work, abstract_inverted_index: { wrong: [9999999] } },
              { ...work, primary_location: { license: 'cc-by-nc' } },
              { ...work, title: 'Private address test@example.org' },
            ]
          : [work, work],
    })
  })
  assert.deepEqual(calls.slice(0, 2), [terms, 'affordable clean energy review'])
  assert(result.unavailable)
  assert.equal(result.sources.length, 1)
  const down = await findSources(question, 'deep', signal, () => {
    throw Error('offline')
  })
  assert(down.unavailable)
  assert.deepEqual(down.sources, [])
  const empty = await findSources('How do forests grow?', 'focused', signal, mock)
  assert.deepEqual(empty.sources, [])
})
test('sensitive, unsafe and cancelled searches do not supply evidence', async () => {
  let calls = 0
  for (const q of [
    'secret=abcd',
    'contact me@example.org',
    'https://example.org',
    'How to hurt someone?',
  ]) {
    const r = await findSources(q, 'focused', signal, () => {
      calls++
    })
    assert.equal(r.skipped, true)
  }
  assert.equal(calls, 0)
  const controller = new AbortController()
  const pending = findSources(question, 'deep', controller.signal, mock)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
})
test('public approval binds the exact research snapshots and replay needs no network', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'oe-lookup-'))
  const db = queue(dir, 'test', true)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const plan = withDirection(routePlan(question, []), 'focused', true)
  const found = await findSources(question, plan.depth, signal, mock)
  const input = {
    question,
    sources: found.sources,
    plan: { ...plan, search: found.query },
    ticket: crypto.randomUUID(),
  }
  assert.throws(() => db.create(input, 'visitor'), /Confirm public/)
  assert.equal(db.receipt('visitor'), undefined)
  input.consent = true
  const r = db.create(input, 'visitor')
  assert.equal(db.create(input, 'visitor').id, r.id)
  while (await db.tick()) {}
  const pkg = pack(db.get(r.id))
  assert.equal(pkg.record.status, 'complete')
  assert.deepEqual(
    pkg.record.sources.map(({ sha256, ...s }) => s),
    found.sources,
  )
  assert.equal(pkg.record.plan.search, terms)
  assert.equal(new Set(pkg.record.steps[0].artifact.refs.slice(0, 3).map((x) => x.source)).size, 3)
  assert.equal(verify(pkg).verified, 2)
  pkg.record.sources[0].text += 'edited'
  assert.throws(() => verify(pkg))
  const open = db.create({ question, sources: [], plan, consent: true }, 'offline')
  while (await db.tick()) {}
  const pending = pack(db.get(open.id))
  assert.match(pending.story.title, /remains open/)
  assert.equal(verify(pending).verified, 1)
})

import { investigate, researchBrief, researchPlan } from '../web/research-review.js'
import { briefHTML } from '../web/exhibit.js'
test('Web research schedules distinct lookups through the last round and checks exact sources', async () => {
  for (const [depth, seconds, rounds, max] of [
    ['focused', 140, 8, 6],
    ['deep', 300, 16, 10],
  ]) {
    let clock = 0
    const queries = [],
      done = []
    const result = await investigate(
      question,
      depth,
      signal,
      (x) => {
        if (x.done) done.push(x)
      },
      {
        now: () => clock,
        wait: async (ms) => {
          clock += ms
        },
        request: (url) => {
          if (url.hostname === 'api.openalex.org') queries.push(url.searchParams.get('search'))
          return mock(url)
        },
      },
    )
    assert.deepEqual(
      queries,
      researchPlan(terms, depth).map((x) => x.phrase),
    )
    assert.equal(new Set(queries).size, rounds)
    assert.equal(clock, seconds * 1000)
    assert.equal(done.length, rounds)
    assert.equal(result.sources.length, Math.min(max, 7))
    assert.equal(new Set(result.sources.map((s) => s.locator)).size, result.sources.length)
    assert(!result.sources.some((s) => s.label === 'Wrong topic'))
    const brief = researchBrief({ plan: { search: terms, depth }, sources: result.sources })
    for (const f of brief.findings) assert(result.sources[f.index].text.includes(f.text))
  }
})
test('failed searches stop promptly, cancellation prevents follow-ups and unsafe input stays local', async () => {
  const c = new AbortController()
  const waits = []
  const wait = async (ms) => waits.push(ms)
  const request = () => {
    throw Error('offline')
  }
  const down = await investigate(question, 'deep', signal, () => {}, { request, wait })
  assert.equal(down.unavailable, true)
  assert.equal(down.sources.length, 0)
  assert.equal(waits.length, 1)
  assert(waits[0] <= 2000)
  assert(
    (
      await investigate('user@example.org', 'deep', signal, assert.fail, {
        request: assert.fail,
        wait,
      })
    ).skipped,
  )
  let calls = 0
  await assert.rejects(
    investigate(question, 'focused', c.signal, () => {}, {
      wait: async () => c.abort(),
      request: (url) => {
        calls++
        return mock(url)
      },
    }),
    { name: 'AbortError' },
  )
  assert.equal(calls, 2)
})
test('the brief preserves numbers and counterevidence and escapes untrusted text and links', () => {
  const sources = [
    {
      label: '<img src=x>',
      locator: 'javascript:bad',
      text: 'The measured clean energy cost fell by 22% over three years compared with the baseline.',
    },
    {
      label: 'Constraints',
      locator: 'openalex.org/W432',
      text: 'However, clean energy costs depend on storage availability and seasonal demand.',
    },
  ]
  const review = researchBrief({ plan: { search: terms, depth: 'focused' }, sources })
  assert.equal(review.findings[0].text, sources[0].text)
  assert.equal(review.findings[1].text, sources[1].text)
  assert.match(briefHTML(review), /https:\/\/openalex.org\/W432/)
  assert.doesNotMatch(briefHTML(review), /<img|javascript:/)
})

test('the web brief distinguishes prices, resource estimates, reliability and background', () => {
  const sources = [
    'A survey of research describes the economic dimensions of affordable and clean energy.',
    'Technical potential for clean energy was estimated at 14 PWh annually in the scenario.',
    'In this scenario the levelised cost of electricity could reach 45 EUR per MWh.',
    'The grid requires storage of 25 GWh during shortages in winter.',
    'However, land costs are excluded from the estimate for new capacity.',
  ].map((text, index) => ({ label: 'Study ' + index, locator: 'openalex.org/W' + index, text }))
  const brief = researchBrief({ plan: { search: terms, depth: 'deep' }, sources })
  const selected = brief.findings
  assert.equal(selected.find((f) => f.label === 'Resource potential').index, 1)
  assert.equal(selected.find((f) => f.label === 'Electricity cost per unit').index, 2)
  assert.equal(selected.find((f) => f.label === 'Reliability and storage').index, 3)
  assert.match(brief.takeaway, /\[2\].*\[4\]/)
  assert(!selected.some((f) => f.index === 0))
  assert(selected.find((f) => f.index === 2).projected)
})

test('ordinary questions retain their own terms, reported effects and conflicting results', () => {
  const query = searchTerms('Do urban trees lower summer temperatures in cities?')
  const plan = researchPlan(query, 'deep')
  assert(plan.every((s) => !s.phrase.includes('electricity')))
  const sources = [
    {
      label: 'District A',
      locator: 'openalex.org/W520',
      text: 'Summer temperatures fell by 12% in the blocks with urban trees.',
    },
    {
      label: 'District B',
      locator: 'openalex.org/W521',
      text: 'However, researchers found no significant difference in summer temperatures at night.',
    },
  ]
  const brief = researchBrief({ plan: { search: query, depth: 'focused' }, sources })
  assert.equal(brief.findings[0].text, sources[0].text)
  assert.equal(brief.findings[1].label, 'Limits and exceptions')
  assert.match(brief.takeaway, /\[1\].*\[2\]/)
  assert.doesNotMatch(briefHTML(brief), /energy|electricity/)
})

test('the Web review switches providers after a rate limit without repeating throttled requests', async () => {
  for (const throttled of ['api.openalex.org', 'en.wikipedia.org']) {
    const calls = [],
      progress = []
    const r = await investigate(question, 'focused', signal, (state) => progress.push(state), {
      wait: async () => {},
      request: (url) => {
        const provider = url.hostname
        if (provider === 'www.ebi.ac.uk') return Response.json({ resultList: { result: [] } })
        calls.push(provider)
        const count = calls.filter((x) => x === provider).length
        return provider === throttled && (provider !== 'api.openalex.org' || count === 2)
          ? new Response(null, { status: 429 })
          : mock(url)
      },
    })
    assert.equal(
      calls.filter((x) => x === throttled).length,
      throttled === 'api.openalex.org' ? 2 : 1,
    )
    assert.equal(calls.filter((x) => x !== throttled).length, 8)
    assert.equal(r.failed, 1)
    assert.equal(progress.at(-1).paused.length, 1)
    assert(r.sources.length > 0)
  }
})

test('fallback rejects incidental monetary figures and identifies missing cost evidence', async () => {
  const requested = []
  const data = await investigate(question, 'focused', signal, () => {}, {
    wait: async () => {},
    request: async (url) => {
      if (url.hostname === 'api.openalex.org') return new Response(null, { status: 429 })
      if (url.hostname === 'www.ebi.ac.uk') return Response.json({ resultList: { result: [] } })
      const q = url.searchParams.get('gsrsearch')
      requested.push(q)
      const pages = [
        {
          title: 'A tax bill',
          lastrevid: 810,
          extract:
            'The bill directs $740 billion in government spending and reduces drug prices. It mentions affordable clean energy in an appendix.',
        },
        {
          title: 'Cost of electricity by source',
          lastrevid: 811,
          extract:
            'Wholesale costs include equipment, operations and transmission. These costs per unit of energy can affect the final price of electricity.',
        },
        {
          title: 'Grid energy storage',
          lastrevid: 812,
          extract:
            'Clean energy supply depends on how much grid storage is available when electricity demand reaches its peak.',
        },
      ]
      return Response.json({ query: { pages } })
    },
  })
  assert.deepEqual(
    requested,
    researchPlan(terms, 'focused').map((s) => s.articleQuery),
  )
  assert.equal(data.sources.length, 2)
  const brief = researchBrief({ plan: { search: terms, depth: 'focused' }, sources: data.sources })
  assert.match(brief.takeaway, /affordability remains unresolved/)
  assert.doesNotMatch(briefHTML(brief), /740|tax bill|drug prices/)
})

test('Deep dive recovers from primary outages and only reuses exact, recent tab matches', async () => {
  const cache = new Map()
  let time = 0,
    attempts = 0
  const wait = async () => {}
  const opts = { cache, wait, now: () => time }
  const offline = () => {
    throw Error('disconnected')
  }
  const paper = {
    pmcid: 'PMC1234',
    title: 'Urban tree cover and heat',
    abstractText:
      'The temperature of urban blocks varies with tree canopy. A comparison found lower temperatures on shaded streets during summer.',
    authorString: 'A Researcher',
    license: 'cc by',
  }
  const q = 'Do urban trees lower summer temperatures?'
  const result = await investigate(q, 'deep', signal, () => {}, {
    ...opts,
    request: async (url, options) => {
      if (url.hostname !== 'www.ebi.ac.uk') return new Response(null, { status: 503 })
      assert.equal(options.credentials, 'omit')
      assert.equal(options.redirect, 'error')
      attempts++
      return Response.json({
        resultList: {
          result: [
            paper,
            { ...paper, license: 'cc by-nc', pmcid: 'PMC9999' },
            { ...paper, pmcid: 'bad' },
          ],
        },
      })
    },
  })
  assert(attempts > 0)
  assert.equal(result.sources.length, 1)
  assert.equal(sourceURL(result.sources[0].locator), 'https://europepmc.org/articles/PMC1234')
  assert(!sourceURL('europepmc.org/articles/PMC1234?other'))
  const repeat = async (question) =>
    investigate(question, 'deep', signal, () => {}, { ...opts, request: offline })
  const recovered = await repeat(q)
  assert.equal(recovered.reused, true)
  assert.deepEqual(recovered.sources, result.sources)
  assert.equal((await repeat('Where do migrating birds stop?')).sources.length, 0)
  time = 1800001
  assert.equal((await repeat(q)).sources.length, 0)
})

test('a transient first-round outage does not terminate Deep dive', async () => {
  let round = 0
  const result = await investigate(
    question,
    'deep',
    signal,
    (s) => {
      round = s.round
    },
    {
      wait: async () => {},
      request: (url) => (round === 1 ? new Response(null, { status: 503 }) : mock(url)),
    },
  )
  assert.equal(round, 16)
  assert(result.sources.length >= 2)
})
test('evidence-free recovery verifies and replays on public and private queues without invented findings', async (t) => {
  for (const demo of [true, false]) {
    const dir = mkdtempSync(join(tmpdir(), 'oe-recovery-'))
    const db = queue(dir, 'test', demo)
    t.after(() => {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    })
    const q = 'Do urban trees lower summer temperatures?'
    const plan = {
      ...withDirection(routePlan(q, []), 'deep', demo),
      search: null,
      recovery: 'outline/1',
    }
    const r = db.create(
      { question: q, sources: [], plan, consent: true, ticket: crypto.randomUUID() },
      'visitor',
    )
    while (await db.tick()) {}
    const pkg = pack(db.get(r.id))
    assert.equal(pkg.record.status, 'complete')
    assert.equal(pkg.record.sources.length, 0)
    assert.match(pkg.story.title, /investigate/)
    assert.match(pkg.story.lead, /summer temperatures/)
    assert.match(pkg.story.lead, /urban trees/)
    assert.equal(verify(pkg).verified, 1)
  }
})

test('fallback searches connect the subject and outcome, even with singular noun forms', async () => {
  const results = [
    [
      'Seasonal pollinators',
      'Researchers surveyed bees at sites with lower summer temperatures. The population increased 40% in those areas.',
    ],
    [
      'Urban trees and wind damage',
      'Storms damaged urban trees during the summer. Residents reported that 50% of trees were affected in one district.',
    ],
    [
      'Urban tree cover',
      'Summer travel increased by 50% across the country. Street tree cover was associated with a lower afternoon temperature on comparable urban blocks.',
    ],
  ]
  const queries = []
  const data = await findSources(
    'Do urban trees lower summer temperatures?',
    'deep',
    signal,
    (url) => {
      if (url.hostname !== 'www.ebi.ac.uk') return new Response(null, { status: 429 })
      queries.push(url.searchParams.get('query'))
      return Response.json({
        resultList: {
          result: results.map(([title, abstractText], i) => ({
            pmcid: 'PMC' + i,
            title,
            abstractText,
            authorString: 'Author',
            license: 'cc by',
          })),
        },
      })
    },
  )
  assert.deepEqual(
    data.sources.map((s) => s.label),
    ['Urban tree cover'],
  )
  assert(
    queries.some((q) => q.includes('TITLE_ABS:"tree"') && q.includes('TITLE_ABS:"temperature"')),
  )
  const brief = researchBrief({
    plan: { search: data.query, depth: 'deep' },
    sources: data.sources,
  })
  assert.match(brief.findings[0].text, /Street tree cover/)
  assert.doesNotMatch(briefHTML(brief), /50%/)
})

test('a study about health effects of clean heating cannot establish energy affordability or capacity', async () => {
  const result = await findSources(question, 'focused', signal, (url) =>
    url.hostname === 'www.ebi.ac.uk'
      ? Response.json({
          resultList: {
            result: [
              {
                pmcid: 'PMC123',
                authorString: 'Author',
                license: 'cc by',
                title: 'Clean energy and cognition',
                abstractText:
                  'The study assessed clean energy adoption in rural households. We observed improved cognitive scores among residents using clean heating.',
              },
            ],
          },
        })
      : new Response(null, { status: 429 }),
  )
  assert.deepEqual(result.sources, [])
})

import { displayStory } from '../web/research-report.js'
import { renderReport } from '../web/exhibit.js'
import { documents } from '../web/outputs.js'
const sampleReport = (text, depth = 'focused') =>
  researchBrief({
    question: 'Does shade reduce water consumption?',
    sources: [
      { kind: 'Research abstract', label: 'Water consumption', locator: 'openalex.org/W999', text },
    ],
    plan: { search: 'shade reduce water consumption', depth },
  })
test('a report draws a same-unit change only when one passage supplies both endpoints', () => {
  for (const depth of ['focused', 'deep']) {
    const brief = sampleReport(
      'Water consumption in the shade decreased from 50% to 30% of the annual allocation.',
      depth,
    )
    assert.deepEqual(
      brief.measurements.rows.map((x) => x.amount),
      [50, 30],
    )
    const html = briefHTML(brief)
    assert.match(html, /Reported change/)
    assert.match(html, /width="144.00"/)
    assert.match(html, /Answer in brief/)
    assert.match(html, /What still needs checking/)
    assert.match(html, /Sources and method/)
    assert.match(html, depth === 'deep' ? /Deep dive/ : /Quick check/)
    assert.deepEqual(brief.coverage.find((r) => r.label === 'shade').refs, [1])
  }
  for (const text of [
    'Water consumption in shade fell from 30% to 10 kg, according to the summary.',
    'In the shade consumption fell from -10% to 5% over a week.',
    'Water consumption in the shade ranged from 10% to 50% of the annual allocation.',
    'Water consumption in shade varied by region. There was no reliable measurement.',
  ])
    assert.equal(sampleReport(text).measurements.rows, undefined)
})
test('cost comparisons retain the locations, units and assumptions of the simulation', () => {
  const brief = researchBrief({
    question,
    plan: { depth: 'deep', search: terms },
    sources: [
      {
        label: 'Microgrid model',
        locator: 'openalex.org/W71',
        text: 'Simulation results show a levelized cost of electricity of USD 0.145 per kilowatt-hour for North and USD 0.059 per kilowatt-hour for South.',
      },
      {
        label: 'Grid storage',
        locator: 'openalex.org/W72',
        text: 'The storage system could reduce emissions if costs fall below US$5 kWh -1 and fuel prices rise by 30%.',
      },
    ],
  })
  assert.deepEqual(
    brief.measurements.rows.map((x) => x.name),
    ['North', 'South'],
  )
  assert.equal(brief.measurements.projected, true)
  assert.match(briefHTML(brief), /Projected comparison/)
  assert.doesNotMatch(briefHTML(brief), /<b>5 kWh<\/b>/)
})
test('report exports preserve the checked record and escape source and question markup', () => {
  const r = {
    question: 'What is <script>shade</script>?',
    plan: { method: 'evidence', search: 'shade', depth: 'focused' },
    steps: [],
    sources: [
      {
        label: '<img onerror=alert(1)>',
        kind: 'Research abstract',
        locator: 'javascript:evil',
        text: 'Shade is an area where a surface receives less direct light than nearby surfaces.',
      },
    ],
  }
  const story = {
    type: 'review',
    visibility: 'private',
    cues: [],
    title: 'Source review',
    exhibits: [],
    question: r.question,
  }
  const pkg = { record: r, story, challenge: null, sha256: 'a'.repeat(64) }
  const before = structuredClone(pkg)
  const enriched = displayStory(r, story)
  const html = renderReport(story, r, null, null, '', '')
  assert.match(html, /research-brief/)
  assert.match(html, /report-bar/)
  assert.doesNotMatch(html, /<script>|<img|javascript:evil/)
  assert.equal(enriched.brief.findings[0].text, r.sources[0].text)
  const outputs = documents(pkg)
  assert.match(outputs['finding.md'], /## Coverage/)
  assert.match(outputs['comparison.svg'], /Extracts mentioning each topic/)
  assert.deepEqual(pkg, before)
})

test('the answer synthesizes consistent and conflicting observations without turning association into causation', () => {
  const review = (other) =>
    researchBrief({
      plan: { search: 'urban trees lower summer temperatures', depth: 'deep' },
      sources: [
        'In shaded neighborhoods, urban trees were associated with lower summer temperatures.',
        other,
      ].map((text, i) => ({ label: 'Site ' + i, locator: 'openalex.org/W' + i, text })),
    })
  const agree = review(
    'We found urban trees were associated with lower temperatures on comparable blocks.',
  )
  assert.match(agree.answer, /link urban trees with lower summer temperatures/)
  const disagree = review(
    'We found urban trees were associated with higher summer temperatures in the coastal sample.',
  )
  assert.match(disagree.answer, /different directions/)
  const nullResult = review(
    'However, researchers found no significant difference in summer temperatures at night.',
  )
  assert.match(nullResult.answer, /mixed/)
})

test('reverse effects, subject modifiers and negations cannot set a directional answer', () => {
  for (const text of [
    'Suburban trees were more sensitive to spring temperature, while high temperatures affected urban trees.',
    'Researchers found fewer urban trees were associated with higher summer temperatures.',
    'Urban trees may be more vulnerable to high temperatures on summer days.',
    'Urban trees were not associated with higher summer temperatures in the comparison.',
    'Urban trees were associated with higher survival rates under high summer temperatures.',
  ]) {
    const brief = researchBrief({
      plan: { search: 'urban trees lower summer temperatures', depth: 'deep' },
      sources: [
        {
          label: 'Cooling',
          locator: 'openalex.org/W100',
          text: 'Field measurements showed urban trees provided shade in summer and changed surface temperatures.',
        },
        { label: 'Other outcomes', locator: 'openalex.org/W200', text },
      ],
    })
    assert.doesNotMatch(brief.answer, /findings link|different directions/)
  }
})

test('a possessive does not displace the topic or the end of a comparison', () => {
  const terms = searchTerms('How has Seoul’s cycling culture changed the city?')
  assert.equal(terms, 'seoul cycling culture changed city')
  assert.ok(researchPlan(terms, 'deep').filter((s) => s.phrase.includes('cycling')).length >= 8)
  assert.match(
    searchTerms(
      'How did charitable spending compare with donations received at the Susan Thompson Buffett and Howard G. Buffett foundations from 2023 to 2025?',
    ),
    /howard.*2023.*2025/,
  )
})
test('a matching setting is not a matching outcome', () => {
  const sources = [
    [
      'Beaver dams and stream temperature',
      'Stream reaches downstream of dams exhibited an average decrease of 2.3°C during summer base-flow conditions.',
    ],
    [
      'Beaver dams and fish',
      'Fish abundance in the stream showed no significant changes upstream of the dams.',
    ],
    [
      'Beaver dams and mountain stream temperatures',
      'At the reach scale, temperatures were found to increase by 0.38 °C (3.8 %).',
    ],
  ].map(([label, text], i) => ({
    label,
    text,
    locator: 'openalex.org/W' + i,
    kind: 'Research abstract',
  }))
  const brief = researchBrief({
    sources,
    plan: { search: 'beaver dams affect stream temperature', depth: 'deep' },
  })
  assert.ok(!brief.findings.some((f) => f.index === 1))
  assert.ok(brief.findings.some((f) => f.index === 2))
  assert.doesNotMatch(brief.paragraphs.join(' '), /null or uncertain/)
})
test('non-comparable strata cannot be reduced to a pooled headline', () => {
  const story = {
    type: 'matched',
    unit: 'MW',
    groups: ['Early', 'Late'],
    title: 'Pooled',
    lead: 'One difference',
    comparisons: [
      { name: 'Overall', delta: 5 },
      { name: 'Supply', delta: 20 },
      { name: 'Demand', delta: -10 },
    ],
  }
  const shown = displayStory({ plan: {} }, story)
  assert.match(shown.title, /opposite|different directions/i)
  assert.match(shown.lead, /Supply.*20.*Demand.*10/)
  assert.equal(story.title, 'Pooled')
})

test('a dated comparison cannot be settled by a measurement outside the requested period', () => {
  const question = 'How did city water use compare in 2023 and 2025?'
  const brief = researchBrief({
    question,
    plan: { search: searchTerms(question), depth: 'deep' },
    sources: [
      {
        label: 'City water use',
        locator: 'openalex.org/W10',
        kind: 'Research abstract',
        text: 'City water use increased by 15% from 2017 through 2018, according to meter readings.',
      },
    ],
  })
  assert.match(brief.answer, /2023.*2025/)
  assert.doesNotMatch(brief.answer, /15%/)
  assert.match(briefHTML(brief), /2023.*2025/)
})
test('a report without the topic does not headline an incidental measurement', () => {
  const brief = researchBrief({
    plan: { search: 'seoul s cycling culture changed city', depth: 'deep' },
    sources: [
      {
        label: 'Seoul',
        locator: 'openalex.org/W10',
        kind: 'Research abstract',
        text: 'The population of Seoul peaked at over 10 million in the city and has decreased since 2014.',
      },
    ],
  })
  assert.doesNotMatch(brief.answer, /population/)
  assert.match(brief.answer, /cycling/)
})
test('past-tense effects reject namesakes and avoid detached quantities and method-only results', () => {
  function review(search, texts) {
    return researchBrief({
      plan: { depth: 'deep', search },
      sources: texts.map((text, i) => ({ label: search, locator: 'openalex.org/W' + i, text })),
    })
  }
  const b = review('london congestion charge affected traffic', [
    'The London congestion charge reduced traffic in the central zone after implementation.',
    'In the London network upgrade, blockchain fees decreased by 13% on average.',
  ])
  assert.deepEqual(
    b.findings.map((f) => f.index),
    [0],
  )
  const water = review('barriers affect river temperature', [
    'We used temperature sensors to measure river temperature at 400 m intervals near barriers.',
    'River temperature below barriers increased by 1.2 °C in July at this site.',
  ])
  assert.match(water.findings[0].text, /1.2/)
  const soil = review('cover crops affect organic carbon', [
    'The study found an increase in organic carbon under cover crops of 0.96 Mg C per hectare per year.',
  ])
  assert.deepEqual(soil.measurements.figures, [])
  assert.doesNotMatch(soil.action, /disposal/)
})
test('a change question favors observed trends over a single snapshot and avoids a malformed intervention', () => {
  const b = researchBrief({
    question: 'How has cycling culture changed the city?',
    plan: { search: 'cycling culture changed city', depth: 'deep' },
    sources: [
      {
        label: 'Cycling culture',
        text: 'Cycling culture was studied in the city where bikes accounted for 2.5% of trips. Cycling increased rapidly over the decade mainly for leisure activities.',
      },
    ],
  })
  assert.match(b.answer, /leisure/)
  assert.doesNotMatch(b.checks.join(' '), /without.*How has/)
})
test('incidental dates and measures in unrelated records cannot stand in for named subjects', () => {
  const question =
    'How did charitable spending compare with donations received at the Susan Thompson Buffett and Howard G. Buffett foundations from 2023 to 2025?'
  const terms = searchTerms(question)
  const brief = researchBrief({
    question,
    plan: { search: terms, depth: 'deep' },
    sources: [
      {
        label: 'A regional food study',
        text: 'In 2023 and 2025, charitable spending on food increased by 9% among participating households.',
      },
    ],
  })
  assert.doesNotMatch(brief.answer, /9%/)
  assert.match(brief.answer, /buffett/i)
  const queries = researchPlan(terms, 'deep').map((s) => s.articleQuery)
  assert.ok(
    queries.some((q) => q.includes('howard') && q.includes('buffett') && !q.includes('2025')),
  )
})
test('screen dated subjects before showing a leading source, even under throttling', async () => {
  const question = 'How did Metro water consumption compare in 2023 and 2025?'
  const titles = []
  const result = await investigate(
    question,
    'deep',
    signal,
    (x) => {
      if (x.top) titles.push(x.top)
    },
    {
      wait: async () => {},
      request: async (url) =>
        url.hostname === 'api.openalex.org'
          ? new Response(null, { status: 429 })
          : url.hostname === 'www.ebi.ac.uk'
            ? Response.json({ resultList: { result: [] } })
            : Response.json({
                query: {
                  pages: [
                    {
                      title: 'Metro water consumption',
                      lastrevid: 741,
                      index: 1,
                      extract:
                        'According to published district accounts, Metro water consumption increased by 28% in the two years ending in 2009.',
                    },
                    {
                      title: 'Metro water accounts',
                      lastrevid: 742,
                      index: 2,
                      extract:
                        'According to published district accounts, Metro water consumption decreased from 100 kg in 2023 to 85 kg in 2025.',
                    },
                  ],
                },
              }),
    },
  )
  assert.deepEqual(
    result.sources.map((s) => s.label),
    ['Metro water accounts'],
  )
  assert.deepEqual([...new Set(titles)], ['Metro water accounts'])
})
test('fallback terms keep subjects instead of bare dates, orphan words and broken plurals', () => {
  for (const q of [
    'How has Seoul’s cycling culture changed the city?',
    'How much did U.S. wind electricity generation change between 2013 and 2023?',
    'How much do street trees reduce summer air temperatures in cities?',
  ]) {
    const plan = researchPlan(searchTerms(q), 'deep')
    for (const s of plan)
      for (const query of [s.alternative, s.articleQuery, s.phrase]) {
        assert.doesNotMatch(query, /^(?:changed city|much u|2013 2023)$|\bcitie\b|\bu s\b/)
        assert.ok(query.split(' ').length > 0)
      }
  }
})
test('the whole intervention is required under throttling and hypotheses are not outcomes', async () => {
  const q = 'How has London’s congestion charge affected traffic?'
  const results = [
    [
      'Court charges',
      'The most common traffic offense was speeding in the county, while the most frequent court charge was a juvenile traffic offense.',
    ],
    [
      'London congestion charge',
      'The London congestion charge aims to reduce traffic by 30% in the city. Traffic entering the charging zone fell by 8% relative to the preceding year.',
    ],
  ]
  const result = await findSources(q, 'deep', signal, async (url) =>
    url.hostname !== 'www.ebi.ac.uk'
      ? new Response(null, { status: 429 })
      : Response.json({
          resultList: {
            result: results.map(([title, abstractText], i) => ({
              pmcid: 'PMC' + i,
              title,
              abstractText,
              authorString: 'Author',
              license: 'cc by',
            })),
          },
        }),
  )
  assert.deepEqual(
    result.sources.map((s) => s.label),
    ['London congestion charge'],
  )
  const report = (search, text) =>
    researchBrief({ plan: { search, depth: 'deep' }, sources: [{ text, label: search }] })
  assert.match(report(result.query, results[1][1]).answer, /8%/)
  assert.match(
    report(
      'beaver dams affect stream temperature',
      'An assumption that beaver dams increase stream temperature by 4 °C is common. Mean stream temperature below the dams declined by 0.2 °C in summer.',
    ).answer,
    /0.2/,
  )
  assert.doesNotMatch(
    report(
      'seoul cycling culture changed city',
      'Seoul cycling tours took place in spring. Cortisol levels increased by 40% after the expedition.',
    ).answer,
    /40%/,
  )
  assert.doesNotMatch(
    report(
      'street trees reduce air temperature',
      'However, street trees had higher water use efficiency as air temperatures increased on hot days.',
    ).answer,
    /higher water/,
  )
})
test('a place and a month cannot qualify an unrelated measurement', async () => {
  const q = 'In Germany in December 2026 how did daily wind and solar generation compare?'
  const result = await findSources(q, 'deep', signal, async (url) =>
    url.hostname !== 'www.ebi.ac.uk'
      ? new Response(null, { status: 429 })
      : Response.json({
          resultList: {
            result: [
              {
                title: 'Daily emergency dispatch in Germany',
                abstractText:
                  'In December 2026 daily emergency dispatch in Germany increased by 9% compared to the same month in the previous year.',
                pmcid: 'PMC10',
                authorString: 'Author',
                license: 'cc by',
              },
            ],
          },
        }),
  )
  assert.equal(result.sources.length, 0)
})
test('open abstracts preserve inequalities beside formatting, and screen scientific uses in context', async () => {
  const q = 'How has London’s congestion charge affected traffic?'
  const result = await findSources(q, 'deep', signal, async (url) =>
    url.hostname !== 'www.ebi.ac.uk'
      ? new Response(null, { status: 429 })
      : Response.json({
          resultList: {
            result: [
              {
                title: 'London congestion charge and traffic',
                pmcid: 'PMC35',
                authorString: 'Author',
                license: 'cc by',
                abstractText:
                  'We exploit the unanticipated nature of a policy change as a natural experiment. In the new zone, traffic declined by 4.9% after the congestion charge. Both differences (P < 0.05 and P < 0.01) held after accounting for CO<sub>2</sub> readings.',
              },
            ],
          },
        }),
  )
  assert.equal(result.sources.length, 1)
  assert.match(result.sources[0].text, /P < 0.05 and P < 0.01.*CO2 readings/)
})
test('an effect must concern the measured variable, not incidental exposures or other quantities', () => {
  const report = (question, search, text) =>
    researchBrief({ question, plan: { search, depth: 'deep' }, sources: [{ text, label: search }] })
  const stream = report(
    'How do barriers affect summer flows?',
    'barriers affect summer flows',
    'The observations suggest that barrier development may influence summer flows through seasonal buffering of extremes.',
  )
  assert.doesNotMatch(stream.paragraphs.join(' '), /terms separately/)
  const crop = report(
    'How do cover crops affect soil organic carbon?',
    'cover crops affect soil organic carbon',
    'In deeper soil, one treatment increased organic carbon content by 22.43% to 10.59 g/kg. Discussion The increased carbon input from cover crops optimized soil structure and increased porosity by 4%.',
  )
  assert.match(crop.answer, /22.43/)
  const storm = report(
    'How much do green roofs reduce stormwater runoff?',
    'much green roofs reduce stormwater runoff',
    'Green roofs may improve water quality in stormwater runoff by removing pollutants. The green roof retained more stormwater per annum (64%) than the roof planted with Sedum spp. (54%).',
  )
  assert.match(storm.answer, /64%.*54%/)
  const street = report(
    'How much do street trees reduce summer air temperatures?',
    'much street trees reduce summer air temperatures',
    'Street and park trees often endure harsher conditions, including increased temperatures and drier soil and air, than those found in urban forests.',
  )
  assert.doesNotMatch(street.answer, /endure/)
  assert.deepEqual(street.measurements.figures, [])
})
test('nearby figures from a different treatment cannot replace the intervention', () => {
  const q = 'How much do street trees reduce summer air temperatures?'
  const r = researchBrief({
    question: q,
    plan: { depth: 'deep', search: searchTerms(q) },
    sources: [
      {
        label: 'Effects of a hot exhaust on street trees',
        text: 'The exhaust created a distinct local environment at the plot scale, with higher air temperature (+6.3 °C) in the afternoon.',
      },
    ],
  })
  assert.doesNotMatch(r.answer, /6.3/)
  assert.deepEqual(r.measurements.figures, [])
})
test('dated recovery keeps discriminating concepts from the middle of the question', () => {
  for (const [question, keep] of [
    [
      'In Germany from December 1 to 26, 2026, how did the average hourly share of demand met by wind and solar compare in the ten busiest hours and all other hours?',
      /wind solar/,
    ],
    [
      'How many days on average did small open AI models take to match leading models released in the first half of 2024 versus the first half of 2025?',
      /ai models/,
    ],
    [
      'Did real weekly pay and employees’ share of US domestic income move in the same direction from 1996 to 2026?',
      /domestic income/,
    ],
    [
      'How did indoor noise from trains and heavy vehicles compare during the first and second halves of 2019?',
      /heavy vehicles/,
    ],
  ]) {
    const p = researchPlan(searchTerms(question), 'deep')
    assert.ok(
      p.slice(1).some((s) => keep.test(s.articleQuery)),
      question,
    )
    assert.ok(
      p.some((s) => keep.test(s.alternative)),
      question,
    )
    for (const s of p.slice(1))
      assert.doesNotMatch(
        s.articleQuery,
        /hours all|same direction|half versus|all other|released half/,
      )
  }
})
test('a dated answer prefers the specified endpoints to a more detailed single-year breakdown', () => {
  const question =
    'How much did the population of Canada change between the 2016 and 2021 censuses?'
  const brief = researchBrief({
    question,
    plan: { search: searchTerms(question), depth: 'deep' },
    sources: [
      {
        label: 'Census',
        text: "In 2021, 27 million people (71.9% of Canada's population) lived in a metropolitan area. Canada's population grew by 5.24 percent between the 2016 and 2021 censuses.",
      },
    ],
  })
  assert.match(brief.answer, /5.24 percent/)
  assert.doesNotMatch(brief.answer, /71.9/)
})
test('a measure on a different process cannot substitute for the last outcome noun', () => {
  const question = 'How does marine heat stress affect coral bleaching?'
  const b = researchBrief({
    question,
    plan: { search: searchTerms(question), depth: 'deep' },
    sources: [
      {
        label: 'Coral bleaching under heat stress',
        text: 'Despite similar heat stress, we measured coral cover declining by 66% compared with the baseline. We found that marine heat stress increased coral bleaching across the monitored reefs.',
      },
    ],
  })
  assert.match(b.answer, /bleaching/i)
  assert.doesNotMatch(b.answer, /66%/)
})
test('explicit comparisons require the requested alternatives and outcome together', () => {
  for (const [question, unrelated, relevant] of [
    [
      'How do electric cars compare with gasoline cars in life cycle greenhouse gas emissions?',
      'A study measured positive attitudes for electric cars compared with gasoline cars. Electric cars accounted for 20% of sales.',
      'Electric cars had 35% lower life cycle greenhouse gas emissions than gasoline cars in this study.',
    ],
    [
      'How does drip irrigation compare with flood irrigation for water use and crop yield?',
      'Drip irrigation on canal dates did not affect yield and reduced irrigation by 106 mm.',
      'Compared with flood irrigation, drip irrigation reduced water use by 12% and increased crop yield by 4%.',
    ],
    [
      'How does rail compare with air travel for travel time?',
      'Rail ticket sales increased by 15% compared with air travel.',
      'Rail reduced travel time by 18% compared with air travel.',
    ],
  ]) {
    const read = (...texts) =>
      researchBrief({
        question,
        plan: { search: searchTerms(question), depth: 'deep' },
        sources: texts.map((text, i) => ({ text, label: 'Study ' + i })),
      })
    assert.deepEqual(
      read(unrelated).findings.map((f) => f.text),
      [],
    )
    assert.deepEqual(
      read(unrelated, relevant).findings.map((f) => f.text),
      [relevant],
    )
  }
})
test('a dated comparison does not add single-year trivia as a qualification', () => {
  const question =
    'How much did the population of Canada change between the 2016 and 2021 censuses?'
  const b = researchBrief({
    question,
    plan: { search: searchTerms(question), depth: 'deep' },
    sources: [
      {
        label: 'Population of Canada',
        text: "Canada's population grew by 5.24 percent between the 2016 and 2021 censuses.",
      },
      {
        label: 'Population of Canada by metro area',
        text: 'However, the Toronto metro population was significantly higher than the local estimate in 2021.',
      },
    ],
  })
  assert.deepEqual(
    b.findings.map((f) => f.index),
    [0],
  )
})
test('partial comparisons expose cited leads without turning them into measurements', () => {
  const question = 'How do express trains compare with local trains in fares and travel time?'
  const sources = [
    {
      locator: 'Study 1',
      label: 'Opinion',
      text: 'The passengers in express trains preferred the window seats compared with local trains.',
    },
    {
      locator: 'Study 2',
      label: 'Transport data',
      text: 'Express trains had significantly higher fares than local trains on the studied routes. Service schedules made travel time difficult to quantify.',
    },
  ]
  const brief = researchBrief({
    question,
    plan: { search: searchTerms(question), depth: 'deep' },
    sources,
  })
  assert.deepEqual(brief.findings, [])
  assert.deepEqual(brief.measurements.figures, [])
  assert.match(briefHTML(brief), /Related passages to check/)
  assert.match(briefHTML(brief), /higher fares/)
  assert.doesNotMatch(briefHTML(brief), /window seats/)
})
test('dated comparisons check coverage rather than an unasked causal effect', () => {
  const question =
    'How much did the population of Canada change between the 2016 and 2021 censuses?'
  const read = (text) =>
    researchBrief({
      question,
      plan: { search: searchTerms(question), depth: 'deep' },
      sources: [{ locator: 'Table', label: 'Census', text }],
    })
  assert.match(
    read(
      "Canada's population grew by 5.24 percent between the 2016 and 2021 censuses.",
    ).checks.join(' '),
    /definitions/,
  )
  assert.match(briefHTML(read('The 2016 census covered the population of Canada.')), /Evidence gap/)
})
