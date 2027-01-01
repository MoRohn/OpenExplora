// Structured adapters. No URL, credentials or free-form search string from the
// browser is forwarded. Only schema-checked identifiers and dates enter URLs.
import { createHash } from 'node:crypto'
import {
  measurementPlan,
  measure,
  indicatorMatch,
  indicatorBase,
  countryMention,
} from '../web/measurements.js'
import { filing } from './filings.mjs'
import { safety } from '../web/safety.js'
const digest = (b) => createHash('sha256').update(b).digest('hex')
const pad = (n) => String(n).padStart(2, '0')
function check(ok) {
  if (!ok) throw Error('Unsupported source format or incomplete coverage')
}
const number = (x) => {
  check(/^-?\d+(\.\d+)?$/.test(x))
  return Number(x)
}
function source(p, label, url, rows, details) {
  check(url.startsWith('https://'))
  const text = JSON.stringify(rows),
    locator = url.slice(8) + ' · ' + details
  check(rows.length && text.length <= 30000 && label.length <= 180 && locator.length <= 300)
  return { kind: p.kind, label, locator, text }
}
function reader(request, signal, stats) {
  const ranges = new Map()
  async function read(url, range, line) {
    const headers = range ? { range: 'bytes=' + range, 'accept-encoding': 'identity' } : {}
    check(++stats.requests <= 82)
    headers['User-Agent'] = 'OpenExplora/1.0 (+https://openexplora.com)'
    if (url.endsWith('.csv') || url.includes('.csv?')) headers.Accept = 'text/csv,*/*'
    const options = {
      signal: AbortSignal.any([signal, AbortSignal.timeout(line ? 70000 : 25000)]),
      headers,
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    }
    let r
    try {
      r = await request(url, options)
    } catch (e) {
      if (
        options.signal.aborted ||
        !['ECONNRESET', 'UND_ERR_SOCKET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(e.cause?.code)
      )
        throw e
      check(++stats.requests <= 82)
      r = await request(url, options)
    }
    if (r.status !== (range ? 206 : 200)) {
      await r.body?.cancel()
      throw Object.assign(Error('Publisher unavailable (' + r.status + ')'), { status: r.status })
    }
    const limit = line ? 165_000_000 : range ? 24_000_000 : 2_000_000
    const blocks = []
    const decoder = new TextDecoder()
    let n = 0,
      tail = ''
    for await (const chunk of r.body) {
      n += chunk.length
      stats.bytes += chunk.length
      check(n <= limit && stats.bytes <= 650_000_000)
      if (line) {
        const rows = (tail + decoder.decode(chunk, { stream: true })).split('\n')
        tail = rows.pop()
        check(tail.length < 10000)
        for (const row of rows) if (row.includes(',990PF,')) line(row.trim())
      } else blocks.push(chunk)
    }
    if (line) {
      if (tail) line(tail.trim())
      return
    }
    const b = Buffer.concat(blocks)
    if (range) {
      const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('content-range'))
      check(
        m &&
          +m[2] - m[1] + 1 === b.length &&
          (range[0] === '-' ? +m[3] - m[1] === -Number(range) : range === m[1] + '-' + m[2]),
      )
    }
    return b
  }
  return {
    text: async (url) => (await read(url)).toString('utf8'),
    json: async (url) => JSON.parse(await read(url)),
    scan: (url, line) => read(url, null, line),
    range: async (url, r) => {
      const key = url + ' ' + r
      if (ranges.has(key)) return ranges.get(key)
      const bytes = await read(url, r)
      if (bytes.length > 500000) {
        ranges.clear()
        ranges.set(key, bytes)
      }
      return bytes
    },
  }
}
async function returns(p, io) {
  const [from, to] = p.years
  const selected = []
  for (let year = from; year <= to; year++) {
    const candidates = []
    await io.scan(
      'https://apps.irs.gov/pub/epostcard/990/xml/' + (year + 1) + '/index_' + (year + 1) + '.csv',
      (row) => {
        if (!row.includes(',' + year + '12,')) return
        const match =
          /^\d*,EFILE,(\d{9}),\d{6},\d{4},(.+),990PF,\d+,(\d{18}),(\d{4}_TEOS_XML_\d\d[A-Za-z])$/.exec(
            row,
          )
        if (!match) return
        const [, ein, title, id, batch] = match
        if (!/\bfoundations?\b/i.test(title)) return
        const words = (title.toLowerCase().match(/[a-z]+/g) || []).filter(
          (w) => w.length > 2 && !['the', 'foundation', 'inc', 'trust', 'corp'].includes(w),
        )
        if (!words.length || !words.every((w) => p.names.includes(w))) return
        check(candidates.length < 128)
        candidates.push({ ein, title: title.replaceAll('"', ''), id, batch, words, year })
      },
    )
    // Require an unambiguous cover of all named entities. A shared surname
    // alone must never select the wrong organization.
    const best = candidates.filter(
      (c) =>
        !candidates.some(
          (other) =>
            other.words.length > c.words.length && c.words.every((t) => other.words.includes(t)),
        ),
    )
    check(
      best.length > 0 &&
        best.length <= 2 &&
        p.names.every((t) => best.some((c) => c.words.includes(t))) &&
        new Set(best.map((c) => c.ein)).size === best.length,
    )
    selected.push(...best)
  }
  check(selected.length <= 10)
  const records = []
  for (const item of selected) {
    const { xml, url } = await filing(io.range, item)
    const get = (s, tag) => {
      const m = new RegExp('<' + tag + '(?: [^>]*)?>([^<]+)</' + tag + '>').exec(s)
      check(m)
      return m[1]
    }
    const { year, title, ein, id } = item
    check(
      get(xml, 'TaxPeriodEndDt') === year + '-12-31' &&
        get(xml, 'TaxPeriodBeginDt') === year + '-01-01' &&
        get(xml, 'EIN') === ein &&
        get(xml, 'ReturnTypeCd') === '990PF',
    )
    const body = xml.match(
      /<AnalysisOfRevenueAndExpenses>([\s\S]*?)<\/AnalysisOfRevenueAndExpenses>/,
    )?.[1]
    check(body)
    const amounts = [
      'ContriRcvdRevAndExpnssAmt',
      'TotalExpensesDsbrsChrtblAmt',
      'ContriPaidDsbrsChrtblAmt',
      'TotOprExpensesDsbrsChrtblAmt',
    ].map((tag) => number(get(body, tag)))
    records.push(
      source(
        p,
        title + ' · ' + year + ' · IRS 990-PF',
        url,
        [[ein, title, year, ...amounts]],
        id + '_public.xml · Part I USD 1a, 26d, 25d, 24d · SHA256 ' + digest(xml),
      ),
    )
  }
  return records
}
async function grid(p, io) {
  const data = new Map(),
    urls = []
  for (const [id] of p.fields) {
    const base = 'https://www.smard.de/app/chart_data/' + id + '/DE/'
    const index = await io.json(base + 'index_hour.json')
    check(Array.isArray(index.timestamps) && index.timestamps.length < 5000)
    const weeks = index.timestamps.filter(
      (t, i, a) => Number.isSafeInteger(t) && t < p.stop && (a[i + 1] ?? Infinity) > p.start,
    )
    check(weeks.length && weeks.length <= 6)
    const values = new Map()
    for (const stamp of weeks) {
      const url = base + id + '_DE_hour_' + stamp + '.json'
      const { series } = await io.json(url)
      check(Array.isArray(series) && series[0]?.[0] === stamp)
      urls.push([url.slice(8), digest(JSON.stringify(series))])
      for (const [t, v] of series)
        if (t >= p.start && t < p.stop) {
          check(!values.has(t) && typeof v === 'number')
          values.set(t, v)
        }
    }
    data.set(id, values)
  }
  const rows = []
  for (let t = p.start; t < p.stop; t += 3600000)
    rows.push([t, ...Array.from(data.values(), (m) => m.get(t))])
  const sources = []
  for (let i = 0; i < rows.length; i += 360)
    sources.push(
      source(
        p,
        'SMARD.de · Bundesnetzagentur · Germany · hourly MWh · CC BY 4.0 · ' + (i + 1),
        'https://www.smard.de/en/downloadcenter/download-market-data/',
        rows.slice(i, i + 360),
        'Adapted · UTC milliseconds, ' + p.fields.map((f) => f[0] + ' ' + f[1]).join(', '),
      ),
    )
  return [
    ...sources,
    {
      label: 'SMARD · hourly series references and SHA256 of the series arrays',
      locator:
        'www.smard.de/en/downloadcenter/download-market-data/ · Bundesnetzagentur · CC BY 4.0',
      kind: 'Source trail',
      text: JSON.stringify(urls),
    },
  ]
}
async function forecasts(p, io) {
  const url = 'https://elalambique.net/datos/apagones-une.csv'
  const period = p.years[0] + '-' + pad(p.month)
  const [header, ...lines] = (await io.text(url)).split(/\r?\n/)
  const keys = header.split(',')
  const rows = new Map()
  for (const line of lines) {
    if (!line.startsWith(period + '-')) continue
    const values = line.split(',')
    const d = values[0]
    check(!rows.has(d))
    const numbers = ['available', 'demand', 'deficit'].map(
      (k) => values[keys.indexOf('peak_' + k + '_mw')],
    )
    rows.set(d, [...numbers.map((x) => (x === '' ? null : number(x))), values.at(-1)])
  }
  const data = [],
    trail = []
  for (let i = 1; i <= p.days; i++) {
    const d = period + '-' + pad(i)
    const record = rows.get(d)
    const path =
      'https://www.cibercuba.com/apagones/sen/partes/' + d.replaceAll('-', '/') + '/original.json'
    let bulletin
    try {
      bulletin = await io.json(path)
    } catch (e) {
      if (![404, 410].includes(e.status)) throw e
    }
    const matches = bulletin?.bodyText
      ?.replace(/(?<=\d)\s+(?=\d)/g, '')
      .match(
        /disponibilidad\D{1,30}(\d+)\s*MW.{0,44}?demanda\D{1,24}(\d+)\s*MW.{0,44}?déficit\D{1,24}(\d+)\s*MW/is,
      )
    let values = record?.slice(0, 3)
    let original = false,
      conflict
    if (
      matches &&
      bulletin.originKind === 'official_telegram' &&
      bulletin.publishedAt?.startsWith(d)
    ) {
      const fields = matches.slice(1).map(number)
      if (values && values.some((v, j) => v !== null && v !== fields[j])) conflict = values
      values = fields
      original = true
      trail.push([d, path.slice(8), digest(bulletin.bodyText)])
    } else if (record) {
      // Retain plain references, never arbitrary URLs in a public extract.
      const ref = record[3]?.replace(/^https?:\/\//, '')
      trail.push([d, ref || 'Table only'])
    }
    check(values && values.every(Number.isFinite))
    data.push([
      d,
      ...values,
      original ? 'bulletin' : 'transcription',
      ...(conflict ? [conflict] : []),
    ])
  }
  check(data.filter((r) => r[4] === 'bulletin').length >= p.days * 0.75)
  return [
    source(
      p,
      'UNE-MINEM · national peak forecasts · ' + period,
      url,
      data,
      'El Alambique table · date, available MW, demand MW, deficit MW, provenance',
    ),
    {
      label: 'CiberCuba · official bulletin mirrors and other publication references by date',
      locator: 'www.cibercuba.com/apagones/sen/partes/ · UNE-MINEM',
      kind: 'Source trail',
      text: JSON.stringify(trail),
    },
  ]
}
async function economics(p, io) {
  const ids = [...new Set(p.fields.flatMap(([id, , , , den]) => (den ? [den, id] : [id])))].sort()
  const url = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + ids.join(',')
  const [header, ...lines] = (await io.text(url)).trim().split(/\r?\n/)
  const columns = header.split(',')
  check(ids.every((id) => columns.includes(id)))
  const raw = []
  for (const line of lines) {
    const values = line.split(','),
      d = values[0]
    if (!p.years.includes(+d.slice(0, 4)) || !/^\d{4}-(01|04|07|10)-01$/.test(d)) continue
    if (ids.some((id) => ['', '.'].includes(values[columns.indexOf(id)]))) continue
    const value = (id) => number(values[columns.indexOf(id)])
    raw.push([d, ...ids.map(value)])
  }
  return [
    source(
      p,
      'US economic observations · BEA and BLS via FRED',
      url,
      raw,
      'Observation date, ' + ids.join(', ') + ' · US seasonally adjusted series',
    ),
  ]
}
async function histories(p, io) {
  const root = 'https://epoch.ai'
  const map = await io.text(root + '/sitemap-data-insights-0.xml')
  const candidates = Array.from(
    map.matchAll(/<loc>https:\/\/epoch\.ai(\/data-insights\/[a-z0-9-]+)<\/loc>/g),
    (m) => m[1],
  )
  const score = (path) =>
    p.keywords.filter((k) => path.split('/').at(-1).split('-').includes(k)).length
  for (const path of candidates.sort((a, b) => score(b) - score(a)).slice(0, 5)) {
    if (!score(path)) break
    const html = await io.text(root + path)
    const links = Array.from(
      html.matchAll(/href="(\/data\/charts\/[a-z0-9-]+\/[a-z0-9_-]+\.csv)"/gi),
      (m) => m[1],
    )
    const all = links.find((x) => /_all_models\.csv$/.test(x)),
      open = links.find((x) => /_open_weight_under_\d+b\.csv$/.test(x))
    if (!all || !open) continue
    const cap = open.match(/under_(\d+)b/)[1]
    check(Number(cap) > 0 && Number(cap) <= 1000)
    const datasets = []
    for (const [tag, file] of [
      ['frontier', all],
      ['challenger', open],
    ]) {
      const [header, ...lines] = (await io.text(root + file)).trim().split(/\r?\n/)
      check(
        header ===
          (tag === 'frontier'
            ? 'Model,Organization,Release date,ECI score'
            : 'Model,Organization,Release date,Parameters (billions),ECI score'),
      )
      const rows = lines.map((line) => {
        const [name, org, date, ...rest] = line.split(',')
        if (tag === 'challenger') {
          const params = number(rest.shift())
          check(params > 0 && params < Number(cap))
        }
        const value = rest.shift()
        check(!rest.length && name && org && /^\d{4}-\d\d-\d\d$/.test(date))
        return [tag, name, date, number(value)]
      })
      datasets.push(
        source(
          p,
          'Epoch AI · ECI · ' +
            (tag === 'frontier' ? 'leading models' : 'open weights below ' + cap + 'B parameters'),
          root + file,
          rows,
          'Adapted under CC BY 4.0 · class, model, release date, ECI · ' + root.slice(8) + path,
        ),
      )
    }
    return datasets
  }
  throw Error('No compatible score tables')
}
async function indicators(p, io) {
  const base = 'https://api.worldbank.org/v2/'
  const [meta, places] = await io.json(base + 'country?format=json&per_page=400')
  check(meta.pages === 1 && places.length === meta.total)
  const countries = places.filter(
    (c) => c.region.id !== 'NA' && /^[A-Z]{3}$/.test(c.id) && countryMention(p, c.name),
  )
  check(countries.length && countries.length <= 2)
  countries.sort(
    (a, b) =>
      p.terms.indexOf(a.name.toLowerCase().split(' ')[0]) -
      p.terms.indexOf(b.name.toLowerCase().split(' ')[0]),
  )
  const [catalog, series] = await io.json(base + 'source/2/indicator?format=json&per_page=2000')
  check(catalog.pages === 1 && catalog.total === series.length)
  const fields = series.filter((v) =>
    indicatorMatch(
      p,
      countries.map((c) => c.name),
      v.name,
    ),
  )
  check(
    fields.length === 1 ||
      (fields.length === 2 &&
        fields[0].name !== fields[1].name &&
        indicatorBase(fields[0].name) === indicatorBase(fields[1].name)),
  )
  const sources = []
  for (const field of fields) {
    check(/^[A-Z0-9.]{2,60}$/.test(field.id))
    const url =
      base +
      'country/' +
      countries.map((c) => c.id).join(';') +
      '/indicator/' +
      field.id +
      '?date=' +
      p.years.join(':') +
      '&format=json'
    const [response, records] = await io.json(url)
    check(response.pages === 1 && response.sourceid === '2')
    const rows = countries.flatMap((country) =>
      p.years.map((y) => {
        const matches = records.filter(
          (r) => r.date === String(y) && r.countryiso3code === country.id,
        )
        check(matches.length === 1)
        const [r] = matches
        check(r.indicator.id === field.id && r.indicator.value === field.name && !r.obs_status)
        return [country.name, field.name, field.id, y, r.value]
      }),
    )
    sources.push(
      source(
        p,
        countries.map((c) => c.name).join(' and ') + ' · ' + field.name,
        url,
        rows,
        'World Bank · World Development Indicators · ' +
          response.lastupdated +
          ' · country, indicator, code, year, value. Check original provider terms.',
      ),
    )
  }
  return sources
}
async function events(p, io) {
  const base = 'https://earthquake.usgs.gov/fdsnws/event/1/'
  const date = (t) => new Date(t).toISOString().slice(0, 10)
  const sources = []
  for (const [i, [start, stop]] of p.windows.entries()) {
    const params = new URLSearchParams({
      starttime: date(start),
      endtime: date(stop),
      minmagnitude: String(p.threshold),
      eventtype: 'earthquake',
    })
    const n = number((await io.text(base + 'count?' + params)).trim())
    check(Number.isInteger(n) && n >= 0 && n <= 799)
    const url = base + 'query?format=geojson&' + params
    const { type, features, metadata } = await io.json(url)
    check(type === 'FeatureCollection' && features.length === n && metadata.count === n)
    const year = p.years[i]
    const rows = [
      [year, start, stop, n],
      ...features.map(({ id, properties: v }) => {
        check(v.type === 'earthquake')
        return [year, id, v.time, v.mag]
      }),
    ]
    for (let j = 0; j < rows.length; j += 320)
      sources.push(
        source(
          p,
          'USGS · global seismic catalog · ' + year + ' · row ' + (j + 1),
          url,
          rows.slice(j, j + 320),
          'First row per window gives year, start, exclusive end and publisher count. Then year, event ID, UTC ms, magnitude.',
        ),
      )
  }
  return sources
}
const adapters = {
  'Event counts': events,
  'Annual indicator': indicators,
  'Annual returns': returns,
  'Daily forecasts': forecasts,
  'Hourly MWh': grid,
  'Economic series': economics,
  'Score history': histories,
}
export async function primary(
  query,
  { request = fetch, signal = AbortSignal.timeout(180000) } = {},
) {
  const plan = measurementPlan(query)
  check(plan && query.length <= 140 && /^[\p{L}\p{N} ]+$/u.test(query) && !safety(query))
  const stats = { requests: 0, bytes: 0 }
  const sources = await adapters[plan.kind](plan, reader(request, signal, stats))
  const result = measure(query, sources)
  check(
    !safety(sources) &&
      !/https?:\/\/|@|(?:password|secret|token|api.?key)\s*[:=]|sk-[\w-]{12,}|BEGIN .*PRIVATE KEY/i.test(
        JSON.stringify(sources),
      ),
  )
  return { sources, checked: result.count, ...stats }
}
