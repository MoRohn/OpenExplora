import test from 'node:test'
import assert from 'node:assert/strict'
import { measurementPlan, measure } from '../web/measurements.js'
test('rank periods by observed load, retain all hours, and reject gaps', () => {
  const q =
    'In Germany from March 1 to 2, 2024, how did the hourly share of demand met by solar compare in the three busiest hours and all other hours?'
  const plan = measurementPlan(q)
  assert.equal(plan.count, 3)
  const rows = Array.from({ length: 48 }, (_, i) => [
    Date.UTC(2024, 2, 1, i - 1),
    i < 3 ? 200 : 100,
    i < 3 ? 10 : 30,
  ])
  const sources = [{ kind: 'Hourly MWh', text: JSON.stringify(rows) }]
  assert.match(measure(q, sources).answer, /5%.*30%/)
  assert.throws(() => measure(q, [{ ...sources[0], text: JSON.stringify(rows.slice(1)) }]))
})
test('an unrelated or unsafe question cannot issue a measurement query', () => {
  for (const q of [
    'What is the capital of Germany?',
    'What was the USA unemployment rate in 2019 and 2021? contact me@example.com',
  ])
    assert.equal(measurementPlan(q), null)
})

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { queue } from '../engine/queue.mjs'
import { pack, verify } from '../engine/record.mjs'
import { routePlan, withDirection } from '../web/guide.js'
import { searchTerms, sourceURL } from '../web/source-search.js'
import { investigate, researchBrief } from '../web/research-review.js'
import { briefHTML } from '../web/exhibit.js'
import { primary } from '../engine/primary.mjs'
import { catalog } from '../engine/primary-service.mjs'
import { expand64, filing } from '../engine/filings.mjs'
const testQuestion =
  'How did real weekly earnings and employee compensation share in the USA change from 1998 to 2018?'
const terms = searchTerms(testQuestion)
const observations =
  'observation_date,GDI,GDICOMP,LES1252881600Q\n1998-01-01,10,5,100\n2018-01-01,20,9,125\n1998-10-01,9,4,88'
const feed = async (url, options) => {
  assert.equal(url, 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=GDI,GDICOMP,LES1252881600Q')
  assert.equal(options.redirect, 'error')
  return new Response(observations)
}

test('question alone reaches original data during a complete literature outage and replays offline', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'oe-data-'))
  const db = queue(dir, 'test', true)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const plan = withDirection(routePlan(testQuestion, []), 'deep', true)
  let denied = 0
  const found = await investigate(
    testQuestion,
    plan.depth,
    new AbortController().signal,
    () => {},
    {
      request: async (url) => {
        if (String(url).includes('openalex.org')) denied++
        return new Response('', { status: 429 })
      },
      wait: async () => {},
      lookupData: (query) => primary(query, { request: feed }),
    },
  )
  assert.equal(denied, 1)
  assert.equal(found.observations, true)
  const input = {
    question: testQuestion,
    plan: { ...plan, search: found.query, observations: 'series/1' },
    sources: found.sources,
    ticket: crypto.randomUUID(),
    consent: true,
  }
  const result = researchBrief(input)
  assert.match(result.answer, /Q1 1998.*2018.*\+25%.*-10%/)
  assert.match(briefHTML(result), /fred\.stlouisfed\.org/)
  const r = db.create(input, 'test')
  while (await db.tick()) {}
  const pkg = pack(db.get(r.id))
  assert.equal(pkg.record.status, 'complete')
  assert.equal(pkg.story.lead, result.answer)
  assert.equal(verify(pkg).verified, 2)
  pkg.record.steps[1].observation = 'edited'
  assert.throws(() => verify(pkg))
})

test('find an unseen series by exact catalog metadata and fail closed on ambiguity or absent endpoints', async () => {
  const q = searchTerms('How did melon harvest in New Zealand change between 1997 and 2000?')
  let ambiguous = false,
    missing = false
  const request = async (url) => {
    const field = { id: 'FRUIT.ML', name: 'Melon harvest' }
    if (url.includes('/country?'))
      return Response.json([
        { total: 1, pages: 1 },
        [{ region: { id: 'X' }, name: 'New Zealand', id: 'NZL' }],
      ])
    if (url.includes('/source/'))
      return Response.json([
        { total: ambiguous ? 2 : 1, pages: 1 },
        ambiguous ? [field, { ...field, id: 'OTHER' }] : [field],
      ])
    assert.equal(
      url,
      'https://api.worldbank.org/v2/country/NZL/indicator/FRUIT.ML?date=1997:2000&format=json',
    )
    return Response.json([
      { pages: 1, sourceid: '2', lastupdated: '2024-05-01' },
      ['2000', '1997'].map((date, i) => ({
        date,
        indicator: { id: field.id, value: field.name },
        countryiso3code: 'NZL',
        value: missing ? null : i + 1,
      })),
    ])
  }
  const result = await primary(q, { request })
  assert.match(measure(q, result.sources).answer, /Melon harvest.*2 in 1997 to 1 in 2000/)
  missing = true
  await assert.rejects(primary(q, { request }))
  ambiguous = true
  await assert.rejects(primary(q, { request }))
})
const records = (kind, rows) => [{ kind, text: JSON.stringify(rows) }]
test('keep only consistent daily forecasts, disclose conflicting transcriptions, compare bulletin subset', () => {
  const q = 'Cuba grid peak demand forecasts in two halves of February 2020'
  const days = Array.from({ length: 29 }, (_, i) => [
    '2020-02-' + String(i + 1).padStart(2, '0'),
    50,
    i < 14 ? 100 : 90,
    i < 14 ? 50 : 40,
    'bulletin',
  ])
  days[1][3] = 777
  days[4][4] = 'transcription'
  days[8].push([49, 100, 50])
  const run = () => measure(q, records('Daily forecasts', days))
  assert.match(run().answer, /0 MW.*-10 MW/)
  assert.match(run().notes.join(' '), /2020-02-02.*2020-02-05.*2020-02-09/)
  assert.match(run().evidence.at(-1), /12 and 15/)
  days.pop()
  assert.throws(run)
})
test('frontier matching uses the earliest qualifying release and refuses right censored cohorts', () => {
  const q = 'Days for compact open models to reach frontier models in 2014 versus 2015'
  const rows = [
    ['frontier', 'A', '2014-03-03', 7],
    ['frontier', 'B', '2015-04-12', 9],
    ['challenger', 'C', '2015-05-01', 10],
    ['challenger', 'D', '2014-03-07', 7],
  ]
  const run = () => measure(q, records('Score history', rows))
  assert.match(run().answer, /4 days.*19 days/)
  rows.splice(2, 1)
  assert.throws(run)
})
test('different reporting years and entities require complete and balanced returns', () => {
  const q =
    'Compare charitable spending and donations received by Orchard Foundation from 2021 to 2022'
  const rows = [
    ['123456789', 'Orchard Foundation', 2021, 1e6, 4e6, 3e6, 1e6],
    ['123456789', 'Orchard Foundation', 2022, 4e6, 2e6, 1e6, 1e6],
  ]
  const run = () => measure(q, records('Annual returns', rows))
  assert.match(run().answer, /\+0.5 million/)
  rows[0][4] = 22
  assert.throws(run)
  rows.shift()
  assert.throws(run)
})
test('bounded reader rejects invalid ZIP members, arbitrary hosts, redirects and oversized requests', async () => {
  assert.equal(expand64(Buffer.from([1, 3, 0, 252, 255, 65, 66, 67]), 3).toString(), 'ABC')
  assert.throws(() => expand64(Buffer.from([1, 3, 0, 252, 255, 65, 66]), 3))
  assert.throws(() => expand64(Buffer.from([1]), 8000001))
  let calls = 0
  await assert.rejects(
    filing(
      () => {
        calls++
      },
      { batch: '../../', id: '1' },
    ),
  )
  await assert.rejects(primary(terms + ' https://example.org', { request: () => calls++ }))
  assert.equal(calls, 0)
  await assert.rejects(
    primary(terms, { request: async () => Response.redirect('https://example.org') }),
  )
  assert.equal(sourceURL('fred.stlouisfed.org/graph/fredgraph.csv?id=GDI&next=bad'), undefined)
})
test('single flight coalesces concurrent lookups and caches only successful data for five minutes', async () => {
  let n = 0,
    t = 0
  const lookup = catalog(
    async (q) => {
      n++
      return primary(q, { request: feed })
    },
    () => t,
  )
  await Promise.all([lookup(terms), lookup(terms)])
  assert.equal(n, 1)
  assert.ok((await lookup(terms)).cached)
  t = 300000
  await lookup(terms)
  assert.equal(n, 2)
  await assert.rejects(lookup('x'.repeat(2048)))
})

test('publisher trails remain publishable and only approved references become links', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'oe-citations-'))
  const db = queue(dir, 'test', true)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const question =
    'In Germany from April 2 to 3, 2022, how did solar share compare in the four busiest hours versus other hours?'
  const query = searchTerms(question),
    stamp = Date.UTC(2022, 3, 1, 22)
  const { sources } = await primary(query, {
    request: async (url) =>
      url.endsWith('index_hour.json')
        ? Response.json({ timestamps: [stamp] })
        : Response.json({
            series: Array.from({ length: 48 }, (_, i) => [
              stamp + i * 3600000,
              url.includes('/410/') ? 120 : 50,
            ]),
          }),
  })
  const plan = {
    ...withDirection(routePlan(question, []), 'deep', true),
    search: query,
    observations: 'series/1',
  }
  const input = { question, plan, sources, consent: true, ticket: crypto.randomUUID() }
  assert.doesNotMatch(JSON.stringify(sources), /https?:\/\//)
  assert.match(briefHTML(researchBrief(input)), /href="https:\/\/www\.smard\.de\/app\/chart_data\//)
  assert.throws(
    () =>
      db.create(
        { ...input, sources: sources.map((s) => ({ ...s, locator: 'https://example.org' })) },
        'restricted',
      ),
    /Remove links/,
  )
  const r = db.create(input, 'visitor')
  while (await db.tick()) {}
  assert.equal(verify(pack(db.get(r.id))).verified, 2)
})

test('dated event counts check the event list against an independent count and reject duplicates', async () => {
  const q = searchTerms(
    'How many earthquakes worldwide of magnitude 7 or higher in the second half of 2006 versus 2011?',
  )
  let bad = false
  const request = async (url) => {
    assert.match(url, /starttime=(2006|2011)-07-01/)
    assert.match(url, /minmagnitude=7&eventtype=earthquake/)
    const y = Number(url.match(/starttime=(\d+)/)[1])
    if (url.includes('/count?')) return new Response('2')
    const features = [1, 2].map((n) => ({
      id: 'event' + y + (bad ? 0 : n),
      properties: { mag: 7 + n / 10, time: Date.UTC(y, 8, n), type: 'earthquake' },
    }))
    return Response.json({ type: 'FeatureCollection', features, metadata: { count: 2 } })
  }
  const { sources } = await primary(q, { request })
  assert.match(measure(q, sources).answer, /2006.*2.*2011.*2/)
  bad = true
  await assert.rejects(primary(q, { request }))
})
test('country pairs keep annual rate definitions separate and compare percentage point changes', async () => {
  const q = searchTerms(
    'How did the participation rate change in Finland compared with Sweden between 2008 and 2017?',
  )
  const places = ['Finland', 'Sweden'].map((name, i) => ({
    name,
    id: ['FIN', 'SWE'][i],
    region: { id: 'EU' },
  }))
  const series = ['national estimate', 'modeled ILO estimate'].map((type, i) => ({
    id: 'JOB.' + i,
    name: 'Participation, total (% of population) (' + type + ')',
  }))
  const request = async (url) => {
    if (url.includes('/country?')) return Response.json([{ total: 2, pages: 1 }, places])
    if (url.includes('/source/')) return Response.json([{ total: 2, pages: 1 }, series])
    const f = series.find((x) => url.includes(x.id))
    return Response.json([
      { pages: 1, sourceid: '2' },
      places.flatMap((c, i) =>
        ['2008', '2017'].map((date, j) => ({
          countryiso3code: c.id,
          indicator: { id: f.id, value: f.name },
          date,
          value: 50 + (i + 1) * j,
        })),
      ),
    ])
  }
  const result = await primary(q, { request })
  assert.equal(result.sources.length, 2)
  const answer = measure(q, result.sources).answer
  assert.match(answer, /Finland.*\+1.*Sweden.*\+2.*percentage points/)
  assert.match(answer, /national estimate/)
  assert.match(answer, /modeled ILO estimate/)
})

test('accept explicit calendar halves and compute the forecast shortfall on the same pairs', () => {
  const query =
    'cuba february 2020 average forecast electricity supply demand evening peak compare 1 14 15 29 shortfall'
  const rows = Array.from({ length: 29 }, (_, i) => [
    '2020-02-' + String(i + 1).padStart(2, '0'),
    i < 14 ? 30 : 50,
    80,
    i < 14 ? 50 : 30,
    'bulletin',
  ])
  const result = measure(query, records('Daily forecasts', rows))
  assert.match(result.answer, /shortfall narrowed by 20 MW/i)
  assert.match(result.evidence.join(' '), /50 → 30 MW/)
  for (const range of [
    '1 14 15 28',
    '1 13 14 29',
    '1 14 16 29',
    '1 14 15 29 actual',
    '1 14 15 29 midday',
    '',
  ])
    assert.equal(measurementPlan(query.replace('1 14 15 29', range)), null)
})

test('distinguish a calendar split from arbitrary day counts even when repeated words are deduplicated', () => {
  const q =
    'forecast cuba september 2023 electricity evening peak availability demand first 15 days versus last mean supply gap mw'
  assert.equal(measurementPlan(q)?.shortfall, true)
  assert.equal(measurementPlan(q.replace('last', 'last 15 days'))?.shortfall, true)
  assert.equal(measurementPlan(q.replace('september', 'october')), null)
  assert.equal(measurementPlan(q.replace('last', 'last 11')), null)
  assert.equal(measurementPlan(q.replace('first', 'previous')), null)
})

test('a deficit question by itself means demand minus supply on the same days, separate from interruptions', () => {
  const q = 'cuba forecast electricity evening peak deficit halves april 2024'
  const rows = Array.from({ length: 30 }, (_, i) => [
    '2024-04-' + String(i + 1).padStart(2, '0'),
    40,
    i < 15 ? 80 : 70,
    i < 15 ? 40 : 30,
    'bulletin',
  ])
  rows[9][3] = 55
  const result = measure(q, records('Daily forecasts', rows))
  assert.match(result.evidence.join(' '), /first half.*higher/i)
  assert.match(result.evidence.join(' '), /demand minus supply.*-10 MW.*-11 MW/i)
  assert.equal(measurementPlan(q.replace('deficit', 'shortfall')).shortfall, true)
  assert.equal(measurementPlan(q.replace('deficit', 'outage duration')), null)
})
