import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { routePlan, withDirection } from '../web/guide.js'
import { findSources, searchTerms, sourceURL } from '../web/source-search.js'
import { queue } from '../engine/queue.mjs'
import { pack, verify } from '../engine/record.mjs'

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
    requests.map(([url]) => url.hostname),
    ['api.openalex.org', 'en.wikipedia.org'],
  )
  for (const [url, options] of requests) {
    assert.equal(url.searchParams.get('search') || url.searchParams.get('gsrsearch'), terms)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.referrerPolicy, 'no-referrer')
  }
  assert.equal(result.sources.length, 3)
  assert.equal(result.sources[0].text, abstract)
  assert.equal(sourceURL(result.sources[0].locator), work.id)
  assert.match(sourceURL(result.sources[1].locator), /oldid=100$/)
  assert.equal(sourceURL('openalex.org/W123@example.org'), undefined)
  assert.equal((await findSources(question, 'deep', signal, mock)).sources.length, 6)
})
test('filter malformed, restricted, irrelevant and duplicate results, retry broad terms and tolerate one provider failing', async () => {
  const calls = []
  const result = await findSources(question, 'deep', signal, (url) => {
    if (url.hostname === 'en.wikipedia.org') return Response.json({}, { status: 503 })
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
  assert.deepEqual(calls, [terms, 'affordable clean energy'])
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
  const wait = async () => {
    throw Error('Unnecessary delay')
  }
  const request = () => {
    throw Error('offline')
  }
  const down = await investigate(question, 'deep', signal, () => {}, { request, wait })
  assert.equal(down.unavailable, true)
  assert.equal(down.sources.length, 0)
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
