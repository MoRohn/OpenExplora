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
