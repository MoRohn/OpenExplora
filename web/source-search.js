import { recordURL } from './measurements.js'
// Discovery happens in the foreground, before consent and the immutable run.
// Only the terms displayed on the review screen go to the disclosed catalogues.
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
  const terms = [
    ...new Set(
      tokens(question.replace(/\bU\.?S\b\.?/g, 'USA').replace(/['’]s\b/gi, '')).filter(
        (w) => !filler.has(w),
      ),
    ),
  ]
  // Keep the comparator and period in longer questions within the existing wire limit.
  const query = terms.join(' ').slice(0, 140).trim()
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

// Europe PMC is a fallback for open abstracts. Request only reusable licenses,
// then check each item again before showing its text or keeping its identifier.
export async function europe(request, query, signal) {
  const data = await readJSON(
    request,
    'https://www.ebi.ac.uk/europepmc/webservices/rest/search',
    {
      query:
        tokens(query)
          .map((word) => 'TITLE_ABS:"' + word + '"')
          .join(' AND ') + ' AND OPEN_ACCESS:y AND (LICENSE:"cc by" OR LICENSE:"cc0")',
      format: 'json',
      resultType: 'core',
      pageSize: '8',
    },
    signal,
  )
  if (!Array.isArray(data.resultList?.result)) throw Error('Invalid catalogue response')
  return data.resultList.result.flatMap((item) => {
    if (
      !/^PMC\d+$/.test(item?.pmcid) ||
      !['cc by', 'cc0'].includes(item.license) ||
      !clean(item.title) ||
      !clean(item.authorString) ||
      !clean(item.abstractText)
    )
      return []
    const doi = /^10\.\d{4,9}\/[\w.()/:;-]{1,100}$/i.test(item.doi) ? ' · DOI ' + item.doi : ''
    return [
      {
        label: clean(
          item.title.replace(/<\/?(?:i|b|em|strong|sup|sub|italic|bold|u)>/gi, ''),
        ).slice(0, 180),
        kind: 'Research abstract',
        locator:
          'europepmc.org/articles/' +
          item.pmcid +
          doi +
          ' · ' +
          clean(item.authorString).slice(0, 90) +
          (/^\d{4}$/.test(item.pubYear) ? ' (' + item.pubYear + ')' : '') +
          ' · ' +
          item.license.toUpperCase() +
          ' · excerpt',
        // Literal inequalities are data. Strip only actual inline markup,
        // retaining adjacency of subscripts, superscripts and italic words.
        text: clean(
          item.abstractText
            .replace(/<\/?(?:i|b|em|strong|sup|sub|italic|bold|u)>/gi, '')
            .replace(
              /<\/?(?:p|br|h[1-6]|title|sec|abstract|jats:[a-z-]+)(?:\s+[^<>]{0,180})?\/?>/gi,
              ' ',
            ),
        ).slice(0, 3500),
      },
    ]
  })
}

// Never turn arbitrary submitted locators into external links.
export function sourceURL(locator) {
  if (recordURL(locator)) return recordURL(locator)
  const ref = locator.split(' · ')[0]
  if (
    /^(?:openalex\.org\/W\d+|europepmc\.org\/articles\/PMC\d+|en\.wikipedia\.org\/w\/index\.php\?oldid=\d+)$/.test(
      ref,
    )
  )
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
