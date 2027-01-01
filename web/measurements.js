// Search publisher schemas by fields. Plans contain no organization identifiers,
// article paths, observed values or preselected comparison results.
const months =
  'january february march april may june july august september october november december'.split(' ')
const numbers = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ')
const day = 86400000
const parts = (x) =>
  x
    .toLowerCase()
    .replace(/\bu\.?s\b\.?/g, 'usa')
    .match(/[a-z0-9]+/g) || []
const has = (s, keys) => keys.split('|').some((k) => (' ' + s + ' ').includes(' ' + k + ' '))
const national = [
  [
    'LES1252881600Q',
    'Real median weekly pay',
    'real weekly pay|real weekly earnings|real median weekly earnings|real median weekly pay',
    '1982–84 USD',
  ],
  [
    'GDICOMP',
    'Compensation share of GDI',
    'employees share|employee compensation share|labor share|compensation share',
    '%',
    'GDI',
  ],
  ['A4102C1Q027SBEA', 'Wage share of GDI', 'wages share|wage share', '%', 'GDI'],
  ['UNRATE', 'Unemployment rate', 'unemployment rate', '%'],
  ['CPIAUCSL', 'Consumer price index', 'consumer price index|cpi', 'index'],
  ['PAYEMS', 'Nonfarm payrolls', 'nonfarm payrolls|payroll employment', 'thousand jobs'],
  ['GDPC1', 'Real GDP', 'real gdp', 'billions of chained dollars'],
]
const fields = [
  ['410', 'Grid load', 'load|demand|consumption'],
  ['4067', 'Wind onshore', 'onshore wind|wind'],
  ['1225', 'Wind offshore', 'offshore wind|wind'],
  ['4068', 'Solar', 'solar|photovoltaics|pv'],
  ['4066', 'Biomass', 'biomass'],
]
const schema = [
  [
    'Event counts',
    'USGS · FDSN event catalog',
    [
      'earthquakes|earthquake|quakes|seismic events',
      'worldwide|global|globally|world',
      'magnitude',
      'count|number|many|frequency|total',
    ],
  ],
  [
    'Annual returns',
    'IRS · Form 990-PF',
    [
      'foundation|foundations|990pf',
      'donations|contributions|gifts|grants',
      'charitable|spending|disbursements|grants',
    ],
  ],
  [
    'Daily forecasts',
    'UNE-MINEM utility channels on Telegram, CiberCuba and El Alambique',
    [
      'cuba|cuban',
      'power|electricity|grid',
      'forecast|forecasts|projected',
      'demand|supply|availability|capacity|shortfall|deficit',
    ],
  ],
  [
    'Hourly MWh',
    'Bundesnetzagentur · SMARD',
    ['germany|german', 'hour|hours', 'busiest|highest|peak|top', 'share|percentage|fraction'],
  ],
  [
    'Score history',
    'Epoch AI · model performance datasets',
    [
      'model|models',
      'match|catch|reach|lag',
      'open|open-weight',
      'leading|frontier|record',
      'days|delay|lag',
    ],
  ],
  ['Economic series', 'BEA and BLS · FRED', ['usa|united states|american']],
]
function midnight(y, m, d) {
  const stamp = Date.UTC(y, m - 1, d)
  const offset = Number(
    new Intl.DateTimeFormat('en', {
      timeZone: 'Europe/Berlin',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(stamp),
  )
  return stamp - offset * 3600000
}
export function measurementPlan(query) {
  if (
    !query ||
    query.length > 2000 ||
    /@|https?:|www\.|\b(?:password|token|secret|private)\b/i.test(query)
  )
    return null
  const tokens = parts(query),
    s = tokens.join(' ')
  const years = [...new Set(tokens.filter((t) => /^(19|20)\d\d$/.test(t)).map(Number))]
  if (!years.length || years.length > 2 || years.at(-1) < years[0]) return null
  const matches = schema.filter(([, , requirements]) => requirements.every((k) => has(s, k)))
  if (!matches.length && years.length === 2 && years[1] - years[0] < 50 && tokens.length >= 4) {
    return {
      kind: 'Annual indicator',
      publisher: 'World Development Indicators and Our World in Data catalogs',
      years,
      terms: tokens.filter((t) => !/^\d{4}$/.test(t)),
    }
  }
  if (matches.length !== 1) return null
  const [kind, publisher] = matches[0]
  const plan = { kind, publisher, years }
  if (months.filter((m) => tokens.includes(m)).length > 1) return null
  const month = months.findIndex((x) => tokens.includes(x)) + 1
  const [y, end] = years
  if (kind === 'Event counts') {
    // A lower bound and an unambiguous UTC window are mandatory.
    const magnitude = s.match(/\bmagnitude (\d)(?: (\d))?\b/)
    if (
      !magnitude ||
      !end ||
      has(
        s,
        'over|above|less|below|stronger than|under|maximum|except|excluding|only|near|region|depth',
      ) ||
      !has(s, 'higher|greater|more|stronger|least|minimum')
    )
      return null
    const threshold = Number(magnitude[1] + '.' + (magnitude[2] || 0))
    const quarter = tokens.find((t) => /^q[1-4]$/.test(t))
    let startMonth = 0,
      length = 12
    if (month) {
      if (
        has(s, 'months|half|quarter|through|until') ||
        tokens.some((t, i) => i === tokens.indexOf(months[month - 1]) + 1 && /^\d{1,2}$/.test(t))
      )
        return null
      startMonth = month - 1
      length = 1
    } else if (quarter) {
      startMonth = (Number(quarter[1]) - 1) * 3
      length = 3
    } else if (has(s, 'first half|second half|last half')) {
      length = 6
      startMonth = has(s, 'first half') ? 0 : 6
    } else if (tokens.includes('months')) {
      const value = tokens[tokens.indexOf('months') - 1]
      length = Number(value) || numbers.indexOf(value)
      if (length < 1 || length > 12 || !has(s, 'first|last')) return null
      startMonth = has(s, 'first') ? 0 : 12 - length
    } else if (has(s, 'days|week|weeks|quarter|half|spring|summer|fall|winter')) return null
    if (threshold < 5 || threshold > 10) return null
    return {
      ...plan,
      threshold,
      windows: years.map((t) => [Date.UTC(t, startMonth, 1), Date.UTC(t, startMonth + length, 1)]),
    }
  }
  if (kind === 'Annual returns') {
    if (y < 2021 || !end || end - y > 4) return null
    const names = tokens.filter(
      (t) =>
        t.length >= 3 &&
        !has(
          t,
          'donations|contributions|gifts|charitable|spending|disbursements|foundation|foundations|received|paid|grants|compared|compare|annual|average|total|difference|each|year|more|less|than|much|give|giving|donated|donation|contribution|spend|spends|over|spent|did|amount|between|from|and|the|how|did|with|for|versus',
        ) &&
        /^[a-z]+$/.test(t),
    )
    if (!names.length) return null
    return { ...plan, names, grants: has(s, 'grants') }
  }
  if (kind === 'Daily forecasts') {
    if (!month || end || has(s, 'morning|midday|actual|outage duration|median')) return null
    const days = new Date(Date.UTC(y, month, 0)).getUTCDate()
    const cut = Math.floor(days / 2)
    const dates = tokens.filter((t) => /^\d{1,2}$/.test(t)).map(Number)
    // Only support the exact calendar partition used by the calculation.
    // Search terms retain only the first occurrence of repeated counts.
    const spans =
      has(s, 'first') &&
      has(s, 'last|final') &&
      has(s, 'days') &&
      dates[0] === cut &&
      (dates.length === 1 ? days === 2 * cut : dates.length === 2 && dates[1] === days - cut)
    if (
      dates.length
        ? !spans && dates.join() !== [1, cut, cut + 1, days].join()
        : !has(s, 'halves|half')
    )
      return null
    return { ...plan, month, days, shortfall: has(s, 'shortfall|deficit|supply gap|demand gap') }
  }
  if (kind === 'Hourly MWh') {
    if (!month || end || y < 2015 || has(s, 'coal|gas|nuclear|hydro|imports|exports')) return null
    const pos = tokens.indexOf(months[month - 1]),
      [a, b] = tokens
        .slice(pos + 1)
        .filter((x) => /^\d{1,2}$/.test(x))
        .slice(0, 2)
        .map(Number)
    const rank = tokens.findIndex((t) => has(t, 'busiest|highest|peak|top'))
    const count = [tokens[rank - 1], tokens[rank + 1]]
      .map((t) => Number(t) || numbers.indexOf(t))
      .find((n) => n > 0 && n <= 168)
    const selected = fields
      .slice(1)
      .filter(
        ([id, , k]) =>
          has(s, k) &&
          !(id === '4067' && has(s, 'offshore') && !has(s, 'onshore')) &&
          !(id === '1225' && has(s, 'onshore') && !has(s, 'offshore')),
      )
    if (
      !count ||
      !selected.length ||
      !a ||
      b < a ||
      !b ||
      b > new Date(Date.UTC(y, month, 0)).getUTCDate()
    )
      return null
    const start = midnight(y, month, a),
      stop = midnight(y, month, b + 1)
    if (stop - start <= count * 3600000) return null
    return { ...plan, fields: [fields[0], ...selected], start, stop, count }
  }
  if (kind === 'Score history') {
    if (
      !end ||
      has(s, 'median|both|quarter') ||
      !has(s, 'small|laptop|compact|local') ||
      /\b\d+\s*([bm]|billion|million)\b/.test(s)
    )
      return null
    return {
      ...plan,
      keywords: tokens.filter((t) => t.length > 2 && /^[a-z]+$/.test(t)),
      half: has(s, 'first half') ? 1 : has(s, 'second half') ? 2 : 0,
    }
  }
  const selected = national.filter(([, , keys]) => has(s, keys))
  if (!selected.length && end && end - y < 50)
    return {
      kind: 'Annual indicator',
      publisher: 'World Development Indicators and Our World in Data catalogs',
      years,
      terms: tokens.filter((t) => !/^\d{4}$/.test(t)),
    }
  if (
    !selected.length ||
    !end ||
    has(
      s,
      'nominal|hourly|after tax|per capita|men|women|female|male|workers under|household|households|annual|monthly|yearly',
    )
  )
    return null
  return { ...plan, fields: selected, quarter: tokens.find((t) => /^q[1-4]$/.test(t))?.slice(1) }
}
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length
const fmt = (n) => String(+n.toFixed(2))
const sign = (n) => (n > 0 ? '+' : '') + fmt(n)
function requireData(condition) {
  if (!condition) throw Error('Incomplete or inconsistent observations')
}
// Match the complete metric and geography. Retain both national and
// modelled estimates only when the publisher specifies the same denominator.
const ignore =
  'between|changed|change|increase|decrease|rise|fall|compare|compared|versus|much|level|levels|over|period|during|world|bank|indicator|data|total|and|of|the|in|at|for|to|by'
const significant = (t) => !has(t, ignore)
export function countryMention(p, country) {
  const place = parts(country).filter(significant).join(' ')
  return place && has(p.terms.filter(significant).join(' '), place)
}
export function indicatorBase(label) {
  return label.replace(/ \((?:national|modeled ILO) estimate\)$/i, '')
}
export function indicatorMatch(plan, countries, indicator) {
  if (!countries.every((name) => countryMention(plan, name))) return false
  const names = countries.flatMap(parts)
  const wanted = plan.terms.filter((t) => significant(t) && !names.includes(t))
  const base = indicatorBase(indicator)
  const rate = /^([^(),]+), total \(% of [^()]+\)$/i.exec(base)
  const field =
    rate && wanted.includes('rate') ? rate[1] + ' rate' : base.replace(/\(years\)$/i, '')
  const terms = parts(field).filter(significant)
  return terms.length > 0 && wanted.slice().sort().join(' ') === terms.sort().join(' ')
}

// Match all substantive terms, including population, denominator and scope.
// This function is also used by offline replay, without a local country list.
export function chartTerms(s) {
  // A verb may separate the metric from its fuel in a question.
  if (/\belectricity\b/i.test(s)) {
    s = s.replace(/\bgenerate(?:d|s)?\b/gi, 'generation')
    if (/\bgeneration\b/i.test(s)) s = s.replace(/\b([a-z]+) power\b/gi, '$1')
  }
  return parts(
    s
      .replace(/\belectricity production\b/gi, 'electricity generation')
      .replace(/\bshare (?:of )?(?:the )?(?:individuals|people|population)\b/gi, 'share population')
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .replace(/\bunited states\b/gi, 'usa')
      .replace(/\bunited kingdom\b/gi, 'uk'),
  ).filter(
    (t) =>
      !has(
        t,
        'annual|between|changed|change|increase|decrease|rise|fall|compare|compared|versus|vs|much|level|levels|over|period|during|and|of|the|in|at|for|to|by|did|how|from',
      ),
  )
}
// Separate comparison and output instructions from the requested metric.
// Do not discard dimensions (e.g. age, denominator or fuel), or assume a
// conversion. Only the publisher's own unit may be omitted from a match.
const distanceRequest = /\bgap (?:between|across) (?:both |two )?(?:countries|nations|economies)\b/
function comparisonTerms(p, unit) {
  let query = p.terms
    .join(' ')
    .replace(
      /\b(?:(?:saw|recorded|experienced|had|showed) )?(?:greater|greatest|smaller|smallest|larger|largest|bigger|biggest|higher|lower) (?:absolute )?(?:increase|decrease|decline|rise|fall|change|difference)s?\b/g,
      'change',
    )
    .replace(/\b(?:absolute )?(?:changes?|differences?)\b/g, 'change')
    .replace(distanceRequest, ' ')
    .replace(/\b(?:both|each) (?:produce|report|record)(?: in)?(?: years?)?\b/g, ' ')
    .replace(/\b(?:both|each) years?\b/g, ' ')

    .replace(/\b(?:which|show|each|country|added|more|or)\b/g, ' ')
    .replace(/\belectricity output\b/g, 'electricity generation')
    .replace(/\b(kilo|mega|giga|tera|peta)watt ?hours?\b/g, (_, prefix) => prefix[0] + 'wh')
  if (unit) {
    const u = unit
      .toLowerCase()
      .replace(/^(kilo|mega|giga|tera|peta)watt[- ]?hours?$/, (_, prefix) => prefix[0] + 'wh')
    if (/^[a-z]+$/.test(u))
      query = query
        .split(' ')
        .filter((t) => t !== u)
        .join(' ')
  }
  return chartTerms(query.replace(/\bmany\b/g, ' '))
}
export function chartCountries(p, title, entities, unit) {
  const terms = comparisonTerms(p, unit)
  const metric = chartTerms(title)
  if (!metric.length || !metric.every((t) => terms.includes(t))) return
  const rest = terms.filter((t) => !metric.includes(t))
  if (!rest.length) return
  const possible = entities
    .map((c) => ({ ...c, tokens: chartTerms(c.name) }))
    .filter((c) => c.tokens.length && has(rest.join(' '), c.tokens.join(' ')))
  const countries = possible.filter(
    (c) =>
      !possible.some(
        (b) => b.tokens.length > c.tokens.length && has(b.tokens.join(' '), c.tokens.join(' ')),
      ),
  )
  if (!countries.length || countries.length > 2) return
  if (
    countries.flatMap((c) => c.tokens).length !== rest.length ||
    !rest.every((t) => countries.some((c) => c.tokens.includes(t)))
  )
    return
  return countries.sort((a, b) => rest.indexOf(a.tokens[0]) - rest.indexOf(b.tokens[0]))
}
export function producerKey(category, label, unit) {
  const suffix = ' (' + unit + ')'
  if (!label.endsWith(suffix)) return
  const metric = label.slice(0, -suffix.length).toLowerCase()
  const name = category.toLowerCase()
  return (
    (name.endsWith(' ' + metric) || name === metric ? name : name + ' ' + metric).replaceAll(
      ' ',
      '_',
    ) +
    '__' +
    unit.toLowerCase()
  )
}
function chartComparison(p, sources) {
  requireData(
    p.kind === 'Annual indicator' &&
      [2, 3].includes(sources.length) &&
      sources[1].kind === 'Source trail',
  )
  const rows = JSON.parse(sources[0].text),
    trail = JSON.parse(sources[1].text)
  requireData(
    Array.isArray(rows) &&
      [2, 4].includes(rows.length) &&
      Array.isArray(trail) &&
      trail.length === 1 &&
      Array.isArray(trail[0]) &&
      trail[0].every((t) => typeof t === 'string' && t.length <= 600),
  )
  const [title, unit, id, producer, citation, metaURL, ...links] = trail[0]
  requireData(
    title &&
      unit &&
      producer &&
      citation &&
      recordURL(metaURL) &&
      metaURL.startsWith('ourworldindata.org/grapher/') &&
      metaURL.endsWith('.metadata.json') &&
      /^\d+$/.test(id),
  )
  const endpoint = 'api.ourworldindata.org/v1/indicators/' + id
  const left = rows[0][3] !== null,
    right = rows[0][4] !== null
  const expected = [
    ...(left ? [metaURL.replace('.metadata.json', '.csv')] : []),
    ...(right ? [endpoint + '.data.json'] : []),
  ]
  requireData(
    expected.length &&
      JSON.stringify(links) === JSON.stringify(expected) &&
      links.every(recordURL) &&
      sources[0].locator.split(' · ')[0] === links[0] &&
      sources[1].locator.split(' · ')[0] === endpoint + '.metadata.json',
  )
  const countries = chartCountries(
    p,
    title,
    rows.filter((r, i) => i % 2 === 0).map(([name, code]) => ({ name, code })),
    unit,
  )
  requireData(
    countries?.length === rows.length / 2 &&
      new Set(countries.map((c) => c.code)).size === countries.length,
  )
  const evidence = [],
    changes = []
  const show = (v) => String(+v.toPrecision(10))
  const signed = (v) => (v > 0 ? '+' : '') + show(v)
  const amount = /^%(?: |$)/.test(unit) ? 'percentage points' : unit
  const levels = countries.map(({ name, code }, i) => {
    const [a, b] = p.years.map((year, j) => {
      const row = rows[2 * i + j]
      const [label, region, t, x, y] = row
      requireData(
        Array.isArray(row) &&
          row.length === 5 &&
          label === name &&
          region === code &&
          /^[A-Z0-9_]{2,24}$/.test(code) &&
          t === year,
      )
      requireData(
        (left ? numeric([x]) : x === null) &&
          (right ? numeric([y]) : y === null) &&
          (!left || !right || x === y),
      )
      return x ?? y
    })
    changes.push(b - a)
    evidence.push(name + ' · ' + show(a) + ' → ' + show(b) + ' ' + unit + '.')
    return name + ' ' + signed(b - a) + ' ' + amount
  })
  if (changes.length === 2)
    evidence.push(
      'Difference in changes, first minus second, ' +
        signed(changes[0] - changes[1]) +
        ' ' +
        amount +
        '.',
    )
  function compareDistance(name, records) {
    const [a, b] = [0, 1].map((i) =>
      Math.abs((records[i][3] ?? records[i][4]) - (records[2 + i][3] ?? records[2 + i][4])),
    )
    evidence.push(
      name +
        ' absolute gap · ' +
        show(a) +
        ' → ' +
        show(b) +
        ' ' +
        amount +
        ' (' +
        signed(b - a) +
        ' ' +
        amount +
        ').',
    )
  }
  const compareGaps = distanceRequest.test(p.terms.join(' '))
  if (compareGaps) {
    requireData(changes.length === 2)
    compareDistance('Catalog', rows)
  }
  if (changes.length === 2 && sources[0].locator.includes(' · field ')) {
    const gap = changes[0] - changes[1]
    const declines =
      changes.every((v) => v <= 0) &&
      has(p.terms.join(' '), 'decline|decrease|fall') &&
      !has(p.terms.join(' '), 'smaller|smallest')
    evidence.push(
      Math.abs(gap) < 1e-10
        ? 'The changes are equal.'
        : countries[(declines ? -gap : gap) > 0 ? 0 : 1].name +
            (changes.every((v) => v >= 0)
              ? ' had the larger increase by '
              : changes.every((v) => v <= 0)
                ? declines
                  ? ' had the larger decline by '
                  : ' had the smaller decline by '
                : ' had the larger net change by ') +
            show(Math.abs(gap)) +
            ' ' +
            amount +
            '.',
    )
  }
  let verification =
    'The producer file remains unchecked. Check the upstream release before using exact figures.'
  let caveat = ''
  if (sources[2]) {
    const original = sources[2]
    requireData(
      original.kind === 'Producer series' &&
        producer.split(', ').includes('Ember') &&
        recordURL(original.locator)?.startsWith('https://files.ember-energy.org/'),
    )
    const data = JSON.parse(original.text)
    requireData(Array.isArray(data) && data.length === rows.length)
    let differences = 0,
      reversed = false
    for (const [i, r] of data.entries()) {
      const [name, code, year, x, y] = rows[i]
      requireData(
        Array.isArray(r) &&
          r.length === 8 &&
          r[0] === name &&
          r[1] === code &&
          r[2] === year &&
          numeric([r[3]]) &&
          r.slice(4).every((f) => typeof f === 'string' && f.length > 0 && f.length <= 120),
      )
      requireData(
        r[6] === data[0][6] && r[7] === data[0][7] && producerKey(r[4], r[5], r[7]) === r[6],
      )
      if ((x ?? y) !== r[3]) differences++
      if (i % 2) {
        const a = data[i - 1][3],
          b = r[3]
        reversed ||= Math.sign(b - a) !== Math.sign(changes[(i - 1) / 2])
        evidence.push(
          'Ember · ' +
            name +
            ' ' +
            show(a) +
            ' → ' +
            show(b) +
            ' ' +
            unit +
            ' (' +
            signed(b - a) +
            ' ' +
            amount +
            ').',
        )
      }
    }
    if (compareGaps) compareDistance('Ember', data)
    if (differences) {
      caveat = ' Catalog and producer values differ.'
      verification =
        'Ember differs at ' +
        differences +
        ' of ' +
        rows.length +
        ' endpoints. ' +
        (reversed
          ? 'The direction of at least one change differs.'
          : 'The direction of each change agrees.') +
        ' Check release dates, definitions and rounding. The headline uses the catalog values.'
    } else
      verification =
        'The producer file and catalog agree at every endpoint. They share an underlying source.'
  }
  return {
    answer: title + ' · ' + p.years.join('–') + ' changes. ' + levels.join(', ') + '.' + caveat,
    notes: [
      verification,
      'The World Bank lookup did not produce a usable match. This comparison uses Our World in Data. Source attribution · ' +
        producer +
        ' · ' +
        citation +
        '.',
      left && right
        ? 'CSV and indicator JSON agree for every endpoint. Both representations share one underlying series.'
        : 'Only ' +
          (left ? 'CSV' : 'indicator JSON') +
          ' was available. The second representation could not be checked.',
    ],
    evidence,
    count: rows.length,
    checks: [
      // Older single-series receipts include the original replay instruction.
      (sources[2] && sources[0].locator.includes(' · field ')
        ? ''
        : 'Compare the series with the originating release. ') +
        'Check definitions and intervening years before inferring a trend.',
    ],
  }
}
function rowsFor(sources, kind) {
  return sources
    .filter((s) => s.kind === kind)
    .flatMap((s) => {
      const rows = JSON.parse(s.text)
      requireData(Array.isArray(rows) && rows.length > 0 && rows.every(Array.isArray))
      return rows
    })
}
const numeric = (xs) =>
  xs.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e14)
const date = (stamp) => new Date(stamp).toISOString().slice(0, 10)
export function measure(query, sources) {
  const p = measurementPlan(query)
  requireData(p)
  if (sources[0]?.kind === 'Chart series') return chartComparison(p, sources)
  requireData(sources.every((s) => s.kind === p.kind || s.kind === 'Source trail'))
  for (const s of sources)
    if (s.kind === 'Source trail') {
      const trail = JSON.parse(s.text)
      requireData(
        Array.isArray(trail) &&
          trail.length <= 100 &&
          trail.every(
            (row) =>
              Array.isArray(row) && row.every((v) => typeof v === 'string' && v.length < 600),
          ),
      )
    }
  const rows = rowsFor(sources, p.kind)
  requireData(rows.length > 0 && rows.length <= 1600)
  const [y, end] = p.years
  let answer,
    checks,
    notes = [],
    evidence = [],
    count = rows.length
  if (p.kind === 'Annual indicator') {
    const series = Map.groupBy(rows, (r) => r[2])
    const countries = [...new Set(rows.map((r) => r[0]))]
    requireData(
      countries.length <= 2 &&
        series.size <= 2 &&
        new Set(rows.map((r) => r[1])).size === series.size,
    )
    requireData(new Set(rows.map((r) => indicatorBase(r[1]))).size === 1)
    const summaries = []
    for (const [id, items] of series) {
      const name = items[0][1]
      requireData(
        [...countries, name, id].every((x) => typeof x === 'string' && x.length <= 150) &&
          indicatorMatch(p, countries, name) &&
          items.length === 2 * countries.length,
      )
      const points = name.includes('%')
      const unit = points ? ' percentage points' : ' in published units'
      const deltas = []
      const show = (n) => String(+n.toFixed(3))
      const signed = (n) => (n > 0 ? '+' : '') + show(n)
      for (const country of countries) {
        const records = items.filter((r) => r[0] === country)
        requireData(records.length === 2)
        const [a, b] = records.map(([, n, , t, value], j) => {
          requireData(n === name && t === p.years[j] && numeric([value]))
          return value
        })
        const levels = ' moved from ' + show(a) + ' in ' + y + ' to ' + show(b) + ' in ' + end
        evidence.push(country + ' · ' + id + levels + '. Difference ' + signed(b - a) + unit + '.')
        deltas.push(b - a)
        if (countries.length === 1) summaries.push(country + ' · ' + name + levels + '.')
      }
      if (countries.length === 2) {
        summaries.push(
          name +
            ' · ' +
            countries.map((c, j) => c + ' ' + signed(deltas[j]) + unit).join(', ') +
            '.',
        )
        evidence.push(
          'Difference in changes (' +
            countries.join(' minus ') +
            ') ' +
            signed(deltas[0] - deltas[1]) +
            unit +
            '.',
        )
      }
    }
    answer = (countries.length === 2 ? y + '–' + end + ' changes. ' : '') + summaries.join(' ')
    notes.push(
      'World Bank annual indicators. These two endpoints cannot establish a continuous trend or its cause. Check rounding against the saved values.',
    )
    if (series.size > 1)
      notes.push('Definitions share underlying data. Keep modeled and national estimates separate.')
    checks = ['Compare definitions, revisions and interim observations against national releases.']
  } else if (p.kind === 'Event counts') {
    const ids = new Set()
    const totals = p.windows.map(([start, stop], i) => {
      const period = rows.filter((r) => r[0] === p.years[i])
      const header = period.shift()
      requireData(
        header?.length === 4 &&
          header[1] === start &&
          header[2] === stop &&
          header[3] === period.length,
      )
      for (const [, id, time, magnitude] of period) {
        requireData(
          typeof id === 'string' &&
            /^[a-z0-9_-]{1,60}$/i.test(id) &&
            !ids.has(id) &&
            numeric([time, magnitude]) &&
            time >= start &&
            time < stop &&
            magnitude >= p.threshold,
        )
        ids.add(id)
      }
      evidence.push(
        date(start) +
          ' through ' +
          date(stop - day) +
          ' UTC · ' +
          period.length +
          ' events, including ' +
          period.filter((r) => r[3] === p.threshold).length +
          ' exactly at the threshold.',
      )
      return period.length
    })
    requireData(ids.size + 2 === rows.length)
    answer =
      'Worldwide earthquakes of magnitude ' +
      p.threshold +
      ' or greater. ' +
      p.years.map((yr, i) => yr + ' recorded ' + totals[i]).join(' and ') +
      '. The difference was ' +
      sign(totals[1] - totals[0]) +
      ' events.'
    notes.push(
      'The USGS event list agrees with its count endpoint. Both draw on one catalog. Aftershocks count separately, and magnitudes can be revised.',
    )
    checks = [
      'Recount after excluding events exactly at the magnitude cutoff. Test a longer interval before inferring a trend.',
    ]
  } else if (p.kind === 'Hourly MWh') {
    requireData(rows.length === (p.stop - p.start) / 3600000)
    const data = rows
      .map(([time, load, ...values], i) => {
        requireData(
          time === p.start + i * 3600000 &&
            load > 0 &&
            numeric([load, ...values]) &&
            values.length === p.fields.length - 1 &&
            values.every((n) => n >= 0),
        )
        return { load, time, pct: (100 * values.reduce((a, b) => a + b, 0)) / load }
      })
      .sort((a, b) => b.load - a.load)
    const split = (items) =>
      [items.slice(0, p.count), items.slice(p.count)].map((group) => avg(group.map((i) => i.pct)))
    const [high, low] = split(data)
    const label = p.fields
      .slice(1)
      .map((f) => f[1])
      .join(' + ')
    answer =
      label +
      ' averaged ' +
      fmt(high) +
      '% of grid load during the ' +
      p.count +
      ' highest-load hours and ' +
      fmt(low) +
      '% during the other ' +
      (count - p.count) +
      ' hours (' +
      sign(high - low) +
      ' percentage points).'
    notes.push(
      'Germany, Europe/Berlin. Each hourly generation-to-load ratio gets equal weight. Load ties use the earliest hour. Local generation does not measure power delivered to individual consumers.',
    )
    const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' })
    const local = (t) => formatter.format(t)
    const groups = Map.groupBy(data, (x) => local(x.time))
    if (groups.size > 1 && data.length - 25 > p.count) {
      const flips = []
      for (const [d, g] of groups) {
        const [a, b] = split(data.filter((r) => !g.includes(r)))
        if (Math.sign(a - b) !== Math.sign(high - low))
          flips.push(d + ' (' + fmt(a) + '% vs ' + fmt(b) + '%)')
      }
      notes.push(
        'Reranking after omitting each day changed the sign in ' +
          flips.length +
          ' of ' +
          groups.size +
          ' tests.' +
          (flips.length ? ' ' + flips.slice(0, 3).join(', ') : ''),
      )
    }
    evidence = [
      count +
        ' consecutive hourly intervals. ' +
        p.fields.map((f) => f[0] + ' ' + f[1]).join(', ') +
        '. Load at the cutoff was ' +
        fmt(data[p.count - 1].load) +
        ' MWh.',
    ]
    checks = [
      'Compare the ratio of total generation to total load. Repeat with one daily peak per day.',
    ]
  } else if (p.kind === 'Daily forecasts') {
    requireData(rows.length === p.days)
    const missing = [],
      omitted = [],
      secondary = [],
      differ = []
    const disputed = []
    const clean = rows.filter(([d, a, b, deficit, source, table], i) => {
      if (source === 'missing') {
        requireData(
          rows[i].length === 5 &&
            d === date(Date.UTC(y, p.month - 1, i + 1)) &&
            [a, b, deficit].every((x) => x === null),
        )
        missing.push(d)
        return false
      }
      requireData(
        d === date(Date.UTC(y, p.month - 1, i + 1)) && numeric([a, b, deficit]) && a >= 0 && b > 0,
      )
      if (source === 'disputed') {
        requireData(b - a === deficit)
        disputed.push(d)
        return false
      }
      requireData(['bulletin', 'transcription'].includes(source))
      if (table) {
        requireData(
          source === 'bulletin' &&
            Array.isArray(table) &&
            table.length === 3 &&
            numeric(table.filter((x) => x !== null)),
        )
        differ.push(
          d + ' (table ' + table.join(', ') + ' vs bulletin ' + [a, b, deficit].join(', ') + ' MW)',
        )
      }
      if (b - a !== deficit) {
        omitted.push(d + ' (' + b + ' − ' + a + ' ≠ ' + deficit + ')')
        return false
      }
      if (source !== 'bulletin') secondary.push(d)
      return true
    })
    const cut = Math.floor(p.days / 2)
    const groups = [
      clean.filter((r) => +r[0].slice(-2) <= cut),
      clean.filter((r) => +r[0].slice(-2) > cut),
    ]
    requireData(groups.every((g) => g.length >= cut * 0.8))
    const labels = ['Available supply', 'Demand']
    if (p.shortfall) labels.push('Forecast shortfall')
    const gaps = labels.map((label, i) => {
      const index = i + 1
      const [a, b] = groups.map((g) => avg(g.map((r) => r[index])))
      evidence.push(label + ': ' + fmt(a) + ' → ' + fmt(b) + ' MW')
      return b - a
    })
    answer =
      'Mean evening peak forecasts changed by ' +
      sign(gaps[0]) +
      ' MW for available supply and ' +
      sign(gaps[1]) +
      ' MW for demand, second period minus first.'
    if (p.shortfall)
      answer +=
        gaps[2] === 0
          ? ' The mean forecast shortfall was unchanged.'
          : ' The mean forecast shortfall ' +
            (gaps[2] < 0 ? 'narrowed' : 'widened') +
            ' by ' +
            fmt(Math.abs(gaps[2])) +
            ' MW.'
    if (p.shortfall && gaps[2] !== 0)
      evidence.push(
        'The ' +
          (gaps[2] < 0 ? 'first' : 'second') +
          ' half had the higher mean forecast deficit by ' +
          fmt(Math.abs(gaps[2])) +
          ' MW. This is demand minus available supply.',
      )
    notes.push(
      'Local days 1–' +
        cut +
        ' versus ' +
        (cut + 1) +
        '–' +
        p.days +
        ' (' +
        groups.map((g) => g.length).join(' and ') +
        ' usable forecasts). These are national forecasts, not actual household outage durations.',
    )
    if (missing.length || disputed.length) {
      requireData(
        groups[1].length >= (p.days - cut) * 0.8 &&
          rows.filter((r) => r[4] === 'bulletin').length >= p.days * 0.75,
      )
    }
    if (disputed.length) answer = 'Excluding disputed days. ' + answer
    if (missing.length) {
      count -= missing.length
      answer = 'Observed days only. ' + answer
      notes.push(
        'No verified peak forecast on ' +
          missing.join(', ') +
          '. These dates are excluded. The observed days may be unrepresentative.',
      )
      const sizes = groups.map(
        (g, k) => g.length + missing.filter((d) => Number(+d.slice(-2) > cut) === k).length,
      )
      for (const [j, label] of (p.shortfall
        ? ['Supply', 'Demand', 'Shortfall']
        : ['Supply', 'Demand']
      ).entries()) {
        const values = clean.map((r) => r[1 + j])
        const bounds = groups.map((g, k) => {
          const sum = g.reduce((n, r) => n + r[1 + j], 0)
          return [Math.min(...values), Math.max(...values)].map(
            (v) => (sum + (sizes[k] - g.length) * v) / sizes[k],
          )
        })
        evidence.push(
          label +
            ' change excluding inconsistent days, if missing days fell within the observed range, ' +
            sign(bounds[1][0] - bounds[0][1]) +
            ' to ' +
            sign(bounds[1][1] - bounds[0][0]) +
            ' MW. This scenario assumes missing days stayed within the observed extremes.',
        )
      }
    }
    if (omitted.length) {
      notes.push('Excluded inconsistent deficits in MW on ' + omitted.join(', ') + '.')
      const [a, b, printed] = [1, 2, 3].map(
        (i) =>
          avg(
            rows
              .slice(cut)
              .filter((r) => !['missing', 'disputed'].includes(r[4]))
              .map((r) => r[i]),
          ) -
          avg(
            rows
              .slice(0, cut)
              .filter((r) => !['missing', 'disputed'].includes(r[4]))
              .map((r) => r[i]),
          ),
      )
      evidence.push(
        'Including inconsistent days as printed gives ' +
          sign(a) +
          ' MW for supply and ' +
          sign(b) +
          ' MW for demand.',
      )
      if (p.shortfall)
        evidence.push(
          'Including those days, the change in demand minus supply is ' +
            sign(b - a) +
            ' MW. The change using printed deficits is ' +
            sign(printed) +
            ' MW.',
        )
    }
    const trail = sources.find((s) => s.kind === 'Source trail')
    if (
      missing.length ||
      disputed.length ||
      sources[0].locator?.includes('see daily references') ||
      trail?.label?.startsWith('UNE-MINEM · dated') ||
      (trail && JSON.parse(trail.text).some((r) => r[1]?.startsWith('t.me/')))
    ) {
      requireData(trail && sources.length === 2)
      const refs = JSON.parse(trail.text)
      requireData(refs.length === rows.length)
      for (const [i, entry] of refs.entries()) {
        const [d, ref, hash, directory, alt, altHash, altDirectory, ...raw] = entry
        const [day, a, b, deficit, origin] = rows[i]
        requireData(d === day && ref)
        if (origin === 'disputed') requireData(entry.length === 10)
        if (origin !== 'bulletin' && origin !== 'disputed') {
          requireData(
            entry.length === 2 && (origin !== 'missing' || ref === 'No verified forecast'),
          )
          continue
        }
        function verified(link, sha, index) {
          if (!/^[a-f0-9]{64}$/.test(sha) || recordURL(link) !== 'https://' + link) return false
          if (link.startsWith('t.me/')) {
            if (!regionalChannels.includes(link.split('/')[2])) return !index
            return (
              index?.startsWith('t.me/s/' + utilityDirectory + '/') &&
              recordURL(index) === 'https://' + index
            )
          }
          return (
            !index &&
            link ===
              'www.cibercuba.com/apagones/sen/partes/' + d.replaceAll('-', '/') + '/original.json'
          )
        }
        requireData(verified(ref, hash, directory))
        if (entry.length > 4) {
          requireData(
            entry.length === 10 &&
              alt !== ref &&
              alt.startsWith('t.me/') &&
              verified(alt, altHash, altDirectory) &&
              raw.every((v) => /^\d{1,5}$/.test(v)),
          )
          if (origin === 'disputed') {
            const other = raw.map(Number)
            const first = [a, b, deficit]
            requireData(
              other[1] - other[0] === other[2] &&
                other.some((n, j) => n !== first[j]) &&
                ref.startsWith('t.me/') &&
                ref.split('/')[2] !== alt.split('/')[2],
            )
            notes.push(
              'Both versions on ' +
                d +
                ' balance. The date is excluded. Supply, demand and deficit in MW were ' +
                first.join(', ') +
                ' versus ' +
                other.join(', ') +
                '.',
            )
            const k = Number(i >= cut)
            const scenario = (values) =>
              values.map((v, j) => {
                const g = groups[k]
                return sign(
                  gaps[j] + ((k ? 1 : -1) * (v - avg(g.map((r) => r[j + 1])))) / (g.length + 1),
                )
              })
            evidence.push(
              'Restoring only ' +
                d +
                ' with each version gives changes in ' +
                labels.join(', ').toLowerCase() +
                ' (MW) of ' +
                [first, other]
                  .map((v) => scenario(v.slice(0, labels.length)).join(', '))
                  .join(' versus ') +
                '.',
            )
            continue
          }
          requireData(b - a === deficit && Number(raw[1]) - Number(raw[0]) !== Number(raw[2]))
          notes.push(
            'Competing bulletin on ' +
              d +
              ' lists ' +
              raw.join(', ') +
              ' MW for supply, demand and deficit. Only ' +
              [a, b, deficit].join(', ') +
              ' MW balances. Both posts are linked.',
          )
        }
      }
      const direct = refs.filter((r) => r[1].startsWith('t.me/') && r[2]).length
      const archived = refs.filter((r) => r[2]).length - direct
      if (!sources[0].locator?.startsWith('elalambique.net/')) {
        requireData(refs.every((r, i) => r[2] || rows[i][4] === 'missing'))
        notes.push('No usable secondary table was available for comparison.')
      }
      notes.push(
        direct +
          ' dated utility bulletins found in public channels, ' +
          archived +
          ' in the mirror and ' +
          (refs.length - archived - direct - missing.length) +
          ' from the table alone. Copies of a UNE release share one origin.',
      )
    }
    if (secondary.length)
      notes.push(
        'Only the transcribed forecast table was available on ' +
          secondary.join(', ') +
          '. Relays of one utility do not constitute independent observations.',
      )
    if (differ.length)
      notes.push(
        'The dated utility bulletin takes precedence over the secondary table when they disagree. ' +
          differ.join('. ') +
          '.',
      )
    const direct = groups.map((g) => g.filter((r) => r[4] === 'bulletin'))
    requireData(direct.every((g) => g.length >= cut * 0.6))
    if (secondary.length) {
      const [a, b] = [1, 2].map(
        (i) => avg(direct[1].map((r) => r[i])) - avg(direct[0].map((r) => r[i])),
      )
      evidence.push(
        'Using only archived utility bulletins (' +
          direct.map((g) => g.length).join(' and ') +
          '), supply changed by ' +
          sign(a) +
          ' MW and demand by ' +
          sign(b) +
          ' MW.' +
          (p.shortfall ? ' The supply gap changed by ' + sign(b - a) + ' MW.' : ''),
      )
    }
    const extra =
      trail &&
      JSON.parse(trail.text).filter(
        (r) => r.length >= 4 && regionalChannels.includes(r[1]?.split('/')[2]),
      )
    if (extra?.length)
      notes.push(
        'The utility directory led to ' +
          extra.length +
          ' additional dated bulletin' +
          (extra.length === 1 ? '' : 's') +
          '. The fourth field on each of those rows links to the directory.',
      )
    checks = [
      'Compare the forecasts with the next day’s reported peak. Check disputed readings against the original releases.',
    ]
  } else if (p.kind === 'Economic series') {
    const ids = [...new Set(p.fields.flatMap(([id, , , , den]) => (den ? [den, id] : [id])))].sort()
    const index = new Map()
    for (const [d, ...values] of rows) {
      requireData(
        typeof d === 'string' &&
          p.years.includes(+d.slice(0, 4)) &&
          /^\d{4}-(01|04|07|10)-01$/.test(d) &&
          !index.has(d) &&
          values.length === ids.length &&
          numeric(values),
      )
      const get = (id) => values[ids.indexOf(id)]
      index.set(
        d,
        p.fields.map(([id, , , , den]) => {
          if (!den) return get(id)
          requireData(get(den) > 0)
          return (100 * get(id)) / get(den)
        }),
      )
    }
    const q = [4, 3, 2, 1].find(
      (i) =>
        (!p.quarter || i === +p.quarter) &&
        p.years.every((year) => index.has(date(Date.UTC(year, 3 * i - 3, 1)))),
    )
    requireData(q)
    const [first, last] = p.years.map((year) => index.get(date(Date.UTC(year, 3 * q - 3, 1))))
    const changes = p.fields.map(([id, name, , unit, den], i) => {
      const a = first[i],
        b = last[i]
      requireData(a > 0)
      evidence.push(
        name +
          ' (' +
          id +
          (den ? ' / ' + den : '') +
          '): ' +
          fmt(a) +
          ' → ' +
          fmt(b) +
          ' ' +
          unit +
          (den ? ' (' + sign(b - a) + ' percentage points)' : ''),
      )
      return name + ' ' + sign(100 * (b / a - 1)) + '%'
    })
    answer =
      'Q' +
      q +
      ' ' +
      y +
      ' to Q' +
      q +
      ' ' +
      end +
      ', relative changes: ' +
      changes.join(', ') +
      '.'
    if (first.length === 2) {
      const product = (last[0] - first[0]) * (last[1] - first[1])
      answer +=
        ' ' +
        (product < 0
          ? 'The two measures moved in opposite directions.'
          : product > 0
            ? 'The two measures moved in the same direction.'
            : 'At least one measure was unchanged.')
    }
    notes.push(
      'Matched ' +
        (p.quarter ? 'requested' : 'latest common') +
        ' calendar quarter. Series use their own starting level. A share is a ratio, and its percentage change differs from its percentage-point change.',
    )
    if (p.fields.some((f) => f[0] === 'LES1252881600Q'))
      notes.push(
        'Real median weekly earnings cover full-time wage and salary workers aged 16+. Domestic employee compensation includes benefits and covers a different population.',
      )
    const other = [1, 2, 3, 4].filter(
      (i) => i !== q && p.years.every((year) => index.has(date(Date.UTC(year, 3 * i - 3, 1)))),
    )
    for (const i of other) {
      const [a, b] = p.years.map((year) => index.get(date(Date.UTC(year, 3 * i - 3, 1))))
      if (a.every((x) => x > 0))
        evidence.push(
          'Q' +
            i +
            ' instead, relative changes in the same order ' +
            a.map((v, j) => sign(100 * (b[j] / v - 1)) + '%').join(', ') +
            '.',
        )
    }
    if (p.fields.some(([id]) => ['UNRATE', 'PAYEMS', 'CPIAUCSL'].includes(id)))
      notes.push('Monthly series use the opening month of each matched quarter.')
    checks = ['Check for revisions and compare full-year averages when all quarters are available.']
  } else if (p.kind === 'Annual returns') {
    const groups = Map.groupBy(rows, (r) => r[0])
    requireData(groups.size >= 1 && groups.size <= 2)
    const results = []
    requireData(
      p.names.every((t) => rows.some((r) => typeof r[1] === 'string' && parts(r[1]).includes(t))),
    )
    for (const [ein, records] of groups) {
      records.sort((a, b) => a[2] - b[2])
      requireData(records.length === end - y + 1)
      const gaps = records.map(([id, name, year, income, spent, grants, expenses], i) => {
        requireData(
          typeof id === 'string' &&
            /^\d{9}$/.test(id) &&
            year === y + i &&
            typeof name === 'string' &&
            name.length <= 180 &&
            numeric([income, spent, grants, expenses]) &&
            grants + expenses === spent,
        )
        return ((p.grants ? grants : spent) - income) / 1e6
      })
      const label = records[0][1] + ' (' + ein + ')'
      results.push(label + ' ' + sign(avg(gaps)) + ' million USD')
      evidence.push(
        label + ' · annual differences in millions, earliest first: ' + gaps.map(sign).join(', '),
      )
      const other = avg(records.map((r) => (r[p.grants ? 4 : 5] - r[3]) / 1e6))
      evidence.push(
        label +
          ' · using ' +
          (p.grants ? 'total charitable spending' : 'grants alone') +
          ' gives ' +
          sign(other) +
          ' million USD per year.',
      )
      if (gaps.length > 1)
        notes.push(
          'Without ' +
            end +
            ', ' +
            records[0][1] +
            ' averaged ' +
            sign(avg(gaps.slice(0, -1))) +
            ' million USD per year.',
        )
    }
    answer =
      y +
      '–' +
      end +
      ' average annual ' +
      (p.grants ? 'grants paid' : 'charitable disbursements') +
      ' minus contributions received: ' +
      results.join('. ') +
      '.'
    notes.push(
      'IRS 990-PF Part I. Line 26(d) includes operating expenses and grants. Line 1(a) includes all donors. Annual flows cannot trace individual gifts.',
    )
    checks = ['Check earlier years, amendments and the timing of large noncash contributions.']
  } else {
    const groups = Map.groupBy(rows, (r) => r[0])
    requireData(groups.size === 2)
    const series = ['frontier', 'challenger'].map((k) => {
      const list = groups.get(k)
      requireData(list?.length > 0)
      const seen = new Set()
      return list
        .map(([, label, d, score]) => {
          requireData(
            typeof d === 'string' &&
              /^\d{4}-\d\d-\d\d$/.test(d) &&
              typeof label === 'string' &&
              label.length <= 150,
          )
          const time = Date.parse(d)
          requireData(
            typeof label === 'string' &&
              numeric([time, score]) &&
              date(time) === d &&
              !seen.has(label + d),
          )
          seen.add(label + d)
          return { label, d, time, score }
        })
        .sort((a, b) => a.time - b.time)
    })
    const cohort = p.years.map((year) => {
      const leaders = series[0].filter(
        (r) => +r.d.slice(0, 4) === year && (!p.half || Math.ceil(+r.d.slice(5, 7) / 6) === p.half),
      )
      requireData(leaders.length)
      const matches = new Map()
      const waits = leaders.map((r) => {
        const next = series[1].find((b) => b.time >= r.time && b.score >= r.score)
        requireData(next)
        const delay = (next.time - r.time) / day
        if (!matches.has(next)) matches.set(next, [])
        matches.get(next).push(delay)
        evidence.push(
          r.label +
            ' (' +
            r.d +
            ', ' +
            r.score +
            ') → ' +
            next.label +
            ' (' +
            next.d +
            ', ' +
            next.score +
            '): ' +
            delay +
            ' days',
        )
        return delay
      })
      if (matches.size < leaders.length)
        notes.push(
          year +
            ' has ' +
            matches.size +
            ' distinct matching releases. Giving each of them equal weight gives ' +
            fmt(avg([...matches.values()].map(avg))) +
            ' days.',
        )
      return (
        (p.half ? 'H' + p.half + ' ' : '') +
        year +
        ': ' +
        fmt(avg(waits)) +
        ' days (' +
        waits.length +
        ' leaders)'
      )
    })
    answer =
      'Average wait for the first listed match on the published score. ' +
      cohort.join(' versus ') +
      '.'
    const limit = sources
      .find((s) => s.label?.includes('open weights below'))
      ?.label.match(/below (\d+)B/)?.[1]
    notes.push(
      (limit
        ? 'Small means open weights below ' + limit + ' billion parameters.'
        : 'Use the size cutoff in the open-weight source table.') +
        ' Release dates come from the table, even when a model name suggests a different date. A match means an equal or higher published ECI score. Rounded scores and repeated matches limit the comparison.',
    )
    checks = [
      'Repeat the score comparison with unrounded scores, independent release dates and different size limits.',
    ]
  }
  return { answer, notes, evidence, checks, count }
}

// Links in imported records must obey the same origin and path restrictions
// as live records. Never follow an arbitrary URL supplied by a source.
// New regional channels need both a reviewed identifier and a live issuer
// directory reference. These names alone do not trigger retrieval.
export const utilityDirectory = 'EmpresaElectricaDeLaHabana'
export const regionalChannels = [
  'EmpresaElectricaPROficial',
  'EEArtemisa',
  'electricamayabeque',
  'EmpresaElectricaMatanzas',
  'empresaelectricacienfuegos1',
  'electricass',
  'eecav',
  'eleclastunas',
  'UNE_EEG',
  'electricastgo',
  'EmpresaElectricaGuantanamo',
]
export function recordURL(locator) {
  const ref = locator.split(' · ')[0]
  if (
    /^files\.ember-energy\.org\/public-downloads\/(?:yearly_full_release_long_format|generation\/outputs\/release_generation_yearly_global)\.csv$/.test(
      ref,
    )
  )
    return 'https://' + ref
  if (
    /^(?:ourworldindata\.org\/grapher\/[a-z0-9-]{2,110}\.(?:csv|metadata\.json)|api\.ourworldindata\.org\/v1\/indicators\/\d{1,16}\.(?:metadata|data)\.json)$/.test(
      ref,
    )
  )
    return 'https://' + ref
  const post = /^t\.me\/s\/([a-zA-Z0-9_]+)\/\d{1,12}$/.exec(ref)
  if (post && regionalChannels.includes(post[1])) return 'https://' + ref
  if (
    /^t\.me\/s\/(?:EmpresaElectricaDeLaHabana|elecholguin|electrico1895|empresa_electrica|informateessp)\/\d{1,12}$/.test(
      ref,
    )
  )
    return 'https://' + ref
  if (
    /^earthquake\.usgs\.gov\/fdsnws\/event\/1\/query\?format=geojson&starttime=\d{4}-\d\d-\d\d&endtime=\d{4}-\d\d-\d\d&minmagnitude=\d{1,2}(?:\.\d)?&eventtype=earthquake$/.test(
      ref,
    )
  )
    return 'https://' + ref
  return /^(?:api\.worldbank\.org\/v2\/country\/[A-Z]{3}(?:;[A-Z]{3})?\/indicator\/[A-Z0-9.]+\?date=\d{4}:\d{4}&format=json|apps\.irs\.gov\/pub\/epostcard\/990\/xml\/\d{4}\/\d{4}_TEOS_XML_\d{2}[A-Za-z]\.zip|www\.smard\.de\/(?:en\/downloadcenter\/download-market-data\/|app\/chart_data\/\d+\/DE\/\d+_DE_hour_\d+\.json)|fred\.stlouisfed\.org\/graph\/fredgraph\.csv\?id=[A-Z0-9,]+|epoch\.ai\/data\/charts\/[a-z0-9-]+\/[a-z0-9_-]+\.csv|elalambique\.net\/datos\/apagones-une\.csv|www\.cibercuba\.com\/apagones\/sen\/partes\/(?:\d{4}\/\d\d\/\d\d\/original\.json)?)$/.test(
    ref,
  )
    ? 'https://' + ref
    : undefined
}
export function measuredBrief({ question, plan, sources }) {
  const { answer, evidence, checks, count, notes } = measure(plan.search, sources)
  return {
    question,
    sources,
    depth: plan.depth,
    answer,
    checks,
    action: checks[0],
    observations: evidence,
    count,
    paragraphs: notes,
    coverage: [],
    findings: [],
    measurements: { figures: [] },
  }
}
