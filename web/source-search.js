// Discovery happens in the foreground, before consent and the immutable run.
// Only the terms displayed on the review screen go to these two fixed endpoints.
import { safety } from './safety.js'

const restricted =
  /@|https?:|www\.|\b(?:password|passphrase|secret|token|api.?key|private key)\b|\bsk-\w+|\d[\d ()+-]{6,}\d|[\p{L}\d_-]{40}/iu
const filler = new Set(
  'a about achieve an and any are as at be been by can could did do does for from give has have how i if in into is it its me might more most my of on or our physically please should so some tell than that the their these this to us virtually was we were what when where which who why will with would you'.split(
    ' ',
  ),
)
const tokens = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
export function searchTerms(question) {
  if (restricted.test(question)) return ''
  const terms = [...new Set(tokens(question).filter((w) => !filler.has(w)))]
  const query = terms.slice(0, 8).join(' ').slice(0, 140).trim()
  return safety(query) ? '' : query
}

async function readJSON(request, endpoint, params, signal) {
  const url = new URL(endpoint)
  url.search = new URLSearchParams(params)
  const response = await request(url, {
    signal,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  })
  if (!response.ok || !response.body)
    throw Object.assign(Error('Search unavailable'), { status: response.status })
  const reader = response.body.getReader(),
    decoder = new TextDecoder()
  let size = 0,
    raw = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return JSON.parse(raw + decoder.decode())
    size += value.byteLength
    if (size > 1000000) {
      await reader.cancel()
      throw Error('Search response too large')
    }
    raw += decoder.decode(value, { stream: true })
  }
}

const clean = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '')
function paper(item) {
  const id = item?.id?.match?.(/^https:\/\/openalex\.org\/(W\d+)$/)?.[1]
  const license = item?.primary_location?.license
  const author = clean(item?.authorships?.[0]?.author?.display_name)
  const title = clean(item?.title)
  if (!id || !title || !author || !['cc-by', 'cc0'].includes(license)) return
  const words = []
  for (const [word, positions] of Object.entries(item.abstract_inverted_index || {})) {
    if (!Array.isArray(positions) || word.length > 200) return
    for (const i of positions) {
      if (!Number.isInteger(i) || i < 0 || i >= 5000 || words[i] !== undefined) return
      words[i] = word
    }
  }
  if (!words.length || words.includes(undefined)) return
  const doi = item.doi?.match?.(/^https:\/\/doi\.org\/(10\.\d{4,9}\/[\w.()/:;-]{1,100})$/i)?.[1]
  const credit = author.slice(0, 80) + (item.authorships.length > 1 ? ' et al.' : '')
  return {
    label: title.slice(0, 180),
    kind: 'Research abstract',
    locator:
      'openalex.org/' +
      id +
      (doi ? ' · DOI ' + doi : '') +
      ' · ' +
      credit +
      (Number.isInteger(item.publication_year) ? ' (' + item.publication_year + ')' : '') +
      ' · ' +
      license.toUpperCase() +
      ' · excerpt',
    text: clean(words.join(' ')).slice(0, 3500),
  }
}
function article(page) {
  if (!Number.isSafeInteger(page?.lastrevid) || page.lastrevid < 1 || !clean(page.title)) return
  return {
    label: clean(page.title).slice(0, 180),
    kind: 'Encyclopedia introduction',
    locator:
      'en.wikipedia.org/w/index.php?oldid=' +
      page.lastrevid +
      ' · Wikipedia contributors · CC BY-SA 4.0 · excerpt',
    text: clean(page.extract).slice(0, 2400),
  }
}

export async function papers(request, query, signal) {
  const data = await readJSON(
    request,
    'https://api.openalex.org/works',
    {
      search: query,
      filter: 'has_abstract:true,locations.license:cc-by|cc0',
      per_page: '10',
      select: 'id,title,doi,abstract_inverted_index,publication_year,primary_location,authorships',
    },
    signal,
  )
  return data.results.map(paper)
}
export async function articles(request, query, signal) {
  const data = await readJSON(
    request,
    'https://en.wikipedia.org/w/api.php',
    {
      action: 'query',
      generator: 'search',
      gsrsearch: query,
      gsrlimit: '6',
      prop: 'extracts|info',
      exintro: '1',
      explaintext: '1',
      exlimit: '6',
      format: 'json',
      formatversion: '2',
      origin: '*',
    },
    signal,
  )
  if (data.error) throw Error('Search unavailable')
  return (data.query?.pages || []).sort((a, b) => a.index - b.index).map(article)
}

// Never turn arbitrary submitted locators into external links.
export function sourceURL(locator) {
  const ref = locator.split(' · ')[0]
  if (/^(?:openalex\.org\/W\d+|en\.wikipedia\.org\/w\/index\.php\?oldid=\d+)$/.test(ref))
    return 'https://' + ref
}

export function usable(s) {
  return !(
    !s ||
    s.text.length < 90 ||
    s.locator.length > 300 ||
    /https?:\/\/|@|(?:password|secret|token|api.?key)\s*[:=]|sk-[\w-]{12,}|BEGIN .*PRIVATE KEY/i.test(
      JSON.stringify(s),
    )
  )
}

export async function findSources(question, depth, signal, request = fetch) {
  const query = searchTerms(question)
  if (!query || safety(question)) return { sources: [], skipped: true }
  const terms = query.split(' ')
  const limit = depth === 'focused' ? 3 : 6
  const results = await Promise.allSettled(
    [papers, articles].map(async (lookup) => {
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(9000)])
      const rank = (rows) =>
        rows
          .flatMap((s) => {
            if (!usable(s)) return []
            const title = new Set(tokens(s.label)),
              body = new Set(tokens(s.text))
            const matches = terms.filter((t) => title.has(t) || body.has(t))
            if (
              !matches.some((t) => body.has(t)) ||
              matches.length < Math.min(terms.length, 2) ||
              safety(s)
            )
              return []
            return [
              { source: s, score: matches.length * 2 + matches.filter((t) => title.has(t)).length },
            ]
          })
          .sort((a, b) => b.score - a.score)
      const best = rank(await lookup(request, query, deadline))
      // A long natural-language query can be too restrictive. Keep checking
      // candidates against the complete set of terms even on a broader search.
      if (best.length || terms.length < 4) return best
      return rank(await lookup(request, terms.slice(-3).join(' '), deadline))
    }),
  )
  signal.throwIfAborted()
  const sources = [],
    seen = new Set()
  // Interleave the two ranked lists so a single catalog cannot crowd out the other.
  for (let i = 0; i < 10; i++)
    for (const result of results) {
      const item = result.value?.[i]?.source
      if (!item || sources.length === limit) continue
      const keys = [
        item.locator.split(' · ')[0],
        tokens(item.label).join(' '),
        tokens(item.text).join(' '),
      ]
      if (keys.some((k) => seen.has(k))) continue
      keys.forEach((k) => seen.add(k))
      sources.push(item)
    }
  return { sources, query, unavailable: results.some((r) => r.status === 'rejected') }
}
