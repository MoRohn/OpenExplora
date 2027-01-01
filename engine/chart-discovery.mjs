// Search the public index locally. The network sees only URLs derived from
// the index, never the user's names or question. Metadata, not the slug,
// decides whether the data can answer the question.
import { table } from './field-data.mjs'
import { chartTerms, chartCountries, producerKey, recordURL } from '../web/measurements.js'

const base = 'https://ourworldindata.org/grapher/'
function requireField(ok) {
  if (!ok) throw Error('Unverified chart data')
}
function rank(p, map) {
  const words = chartTerms(p.terms.join(' '))
  const candidates = new Map()
  for (const [, slug] of map.matchAll(
    /<loc>https:\/\/ourworldindata\.org\/grapher\/([a-z0-9-]{2,110})<\/loc>/g,
  )) {
    const terms = chartTerms(slug.replace(/-per-country$/, '').replaceAll('-', ' '))
    // Slugs can differ from the formal name. Search nearby titles too,
    // but never treat a partial match here as a verified variable.
    const overlap = terms.filter((w) => words.includes(w)).length
    const extra = terms.length - overlap
    if (!overlap || extra > 1) continue
    const size = overlap - 2 * extra
    candidates.set(slug, { size, extra })
  }
  return [...candidates.keys()]
    .sort(
      (a, b) =>
        candidates.get(a).extra - candidates.get(b).extra ||
        candidates.get(b).size - candidates.get(a).size ||
        a.length - b.length,
    )
    .slice(0, 6)
    .map((slug) => ({ slug, extra: candidates.get(slug).extra }))
}
function parseValue(v) {
  requireField(
    typeof v === 'number' || (typeof v === 'string' && /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(v)),
  )
  requireField(Number.isFinite(Number(v)))
  return Number(v)
}
function extract(format, data, keys, labels) {
  const result = Array(keys.length).fill(null)
  function record(i, v) {
    requireField(result[i] === null)
    result[i] = parseValue(v)
  }
  if (format === 'CSV') {
    const { header, records } = table(data, ['Entity', 'Code', 'Year'])
    requireField(header.length === 4 && labels.includes(header[3]))
    for (const row of records) {
      const index = keys.findIndex(
        ([c, y]) => (c.code === row.Code || c.name === row.Entity) && String(y) === row.Year,
      )
      if (index < 0) continue
      const [c] = keys[index]
      requireField(c.code === row.Code && c.name === row.Entity)
      record(index, row[header[3]])
    }
  } else {
    const { values, entities, years } = JSON.parse(data)
    requireField(
      [values, entities, years].every((a) => Array.isArray(a) && a.length === values.length),
    )
    for (let i = 0; i < values.length; i++) {
      const index = keys.findIndex(([c, y]) => c.id === entities[i] && y === years[i])
      if (index >= 0) record(index, values[i])
    }
  }
  requireField(result.every((v) => v !== null))
  return result
}
async function optional(io, url) {
  try {
    return await io.text(url)
  } catch (e) {
    if (
      e.status === 404 ||
      e.status === 410 ||
      e.status >= 500 ||
      e.name === 'TimeoutError' ||
      e.cause?.code
    )
      return null
    throw e
  }
}
// An index export can lag its producer. Use only declared, reusable files
// with known schemas. A migration notice can nominate one validated release.
async function producerFile(io, meta, keys, source) {
  const { shortName, shortUnit } = meta
  if (!shortName || !shortUnit) return
  const origin = meta.origins.find(
    (o) =>
      o.producer === 'Ember' &&
      o.license?.name === 'CC BY 4.0' &&
      o.urlDownload ===
        'https://files.ember-energy.org/public-downloads/yearly_full_release_long_format.csv',
  )
  if (!origin) return
  const initial = origin.urlDownload
  let url = initial
  // Preselect only potential rows from this line-oriented feed. Parse and
  // verify every selected field below. Refuse multiline format changes.
  async function readFile() {
    const lines = []
    const codes = [...new Set(keys.map(([c]) => c.code))]
    let size = 0
    await io.scan(url, (line) => {
      requireField(line.length < 10000 && (line.match(/"/g)?.length || 0) % 2 === 0)
      if (!line) return
      if (lines.length < 2 || codes.some((c) => line.includes(c))) {
        size += line.length
        requireField(size < 1000000)
        lines.push(line)
      }
    })
    return table(lines.join('\n'))
  }
  let data = await readFile()
  if (data.header.join(',') === 'notice,new_url') {
    const [change, ...extra] = data.records
    url = change?.new_url
    requireField(
      !extra.length &&
        url?.startsWith('https://files.ember-energy.org/') &&
        recordURL(url.slice(8)) === url &&
        url !== initial,
    )
    data = await readFile()
  }
  const cols = ['Area', 'ISO 3 code', 'Year', 'Area type', 'Electricity source']
  requireField(cols.every((k) => data.header.includes(k)))
  const labels = data.header.filter((k) => k.endsWith(' (' + shortUnit + ')'))
  const rows = Array(keys.length).fill(null)
  for (const r of data.records) {
    if (r['Area type'] !== 'Country or economy') continue
    const i = keys.findIndex(([c, y]) => r['ISO 3 code'] === c.code && r.Year === String(y))
    if (i < 0) continue
    const category = r['Electricity source']
    for (const label of labels) {
      if (producerKey(category, label, shortUnit) !== shortName) continue
      const [c, y] = keys[i]
      requireField(rows[i] === null && c.name === r.Area)
      rows[i] = [c.name, c.code, y, parseValue(r[label]), category, label, shortName, shortUnit]
    }
  }
  requireField(rows.every(Boolean))
  return source(
    { kind: 'Producer series' },
    'Ember · yearly release · CC BY 4.0',
    url,
    rows,
    'Country, code, year, value, source, field, variable and unit',
  )
}
export async function discover(p, io, source) {
  const paths = rank(p, await io.text('https://ourworldindata.org/sitemap.xml'))
  const matches = new Map()
  let widened = false
  for (const { slug, extra } of paths) {
    // Widen the index search only if the exact pass found no usable series.
    if (extra && matches.size && !widened) break
    if (extra) widened = true
    const root = base + slug
    let chart
    try {
      chart = await io.json(root + '.metadata.json')
    } catch (e) {
      if (e.status === 429) throw e
      continue
    }
    if (chart?.chart?.originalChartUrl !== root || Object.keys(chart.columns ?? {}).length !== 1)
      continue
    const [[name, column]] = Object.entries(chart.columns)
    const { titleShort, unit, owidVariableId: id } = column
    if (!Number.isSafeInteger(id) || id <= 0 || !unit || !titleShort || !chart.chart.citation)
      continue
    const endpoint = 'https://api.ourworldindata.org/v1/indicators/' + id
    if (column.fullMetadata !== endpoint + '.metadata.json') continue
    const metadata = await optional(io, endpoint + '.metadata.json')
    if (metadata === null) continue
    const meta = JSON.parse(metadata)
    if (
      meta.id !== id ||
      meta.unit !== unit ||
      (column.shortUnit && meta.shortUnit !== column.shortUnit) ||
      meta.name !== name ||
      meta.nonRedistributable !== false
    )
      continue
    const labels = [titleShort, name]
    if (chart.chart.title?.toLowerCase() === titleShort.replace(/^Total /i, '').toLowerCase())
      labels.push(chart.chart.title)
    const entities = meta.dimensions?.entities?.values || []
    const title = labels.find((label) => chartCountries(p, label, entities))
    if (!title) continue
    const countries = chartCountries(p, title, entities)
    if (
      !countries ||
      !countries.every((c) => Number.isInteger(c.id) && /^[A-Z0-9_]{2,24}$/.test(c.code))
    )
      continue
    if (!Array.isArray(meta.origins)) continue
    const producers = [...new Set(meta.origins.map((o) => o.producer).filter(Boolean))]
    if (!producers.length) continue
    matches.set(id, {
      root,
      unit,
      id,
      display: meta.display?.name,
      origin: { shortUnit: meta.shortUnit, shortName: meta.shortName, origins: meta.origins },
      title,
      titleShort,
      name,
      endpoint,
      countries,
      producers,
      citation: chart.chart.citation,
    })
  }
  requireField(matches.size === 1)
  const [
    {
      root,
      unit,
      id,
      display,
      origin,
      title,
      titleShort,
      name,
      endpoint,
      countries,
      producers,
      citation,
    },
  ] = matches.values()
  const keys = countries.flatMap((c) => p.years.map((y) => [c, y]))
  const csvURL = root + '.csv',
    jsonURL = endpoint + '.data.json'
  const csv = await optional(io, csvURL)
  const left = csv === null ? null : extract('CSV', csv, keys, [name, titleShort, title, display])
  const json = await optional(io, jsonURL)
  const right = json === null ? null : extract('JSON', json, keys)
  requireField(left || right)
  const rows = keys.map(([c, y], i) => [c.name, c.code, y, left?.[i] ?? null, right?.[i] ?? null])
  const info = [
    [
      title,
      unit,
      String(id),
      producers.slice(0, 6).join(', '),
      citation,
      root.slice(8) + '.metadata.json',
      ...(left ? [csvURL.slice(8)] : []),
      ...(right ? [jsonURL.slice(8)] : []),
    ],
  ]
  let original
  try {
    original = await producerFile(io, origin, keys, source)
  } catch (e) {
    if (e.name === 'AbortError') throw e
    // An inaccessible or incompatible file cannot verify this catalog.
    // The report explicitly marks the producer release unchecked.
  }
  return [
    source(
      { kind: 'Chart series' },
      title + ' · ' + unit,
      left ? csvURL : jsonURL,
      rows,
      'Our World in Data · entity, code, year, CSV value, indicator JSON value. A blank means the format was unavailable.',
    ),
    source(
      { kind: 'Source trail' },
      'Indicator definition and data producers',
      endpoint + '.metadata.json',
      info,
      'Our World in Data · variable, unit, ID, producers, attribution and source files',
    ),
    ...(original ? [original] : []),
  ]
}
