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
    'UNE-MINEM bulletins via CiberCuba and El Alambique',
    [
      'cuba|cuban',
      'power|electricity|grid',
      'forecast|forecasts|projected',
      'demand|supply|availability|capacity',
      'halves|half',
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
      publisher: 'World Development Indicators catalog',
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
    if (!month || end || has(s, 'morning|midday|actual|shortfall')) return null
    return { ...plan, month, days: new Date(Date.UTC(y, month, 0)).getUTCDate() }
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
      publisher: 'World Development Indicators catalog',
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
// Require an unambiguous, complete indicator name from publisher metadata.
// Never infer a unit, assign a partial country name or select a related series.
export function indicatorMatch(plan, country, indicator) {
  const ignore =
    'between|changed|change|increase|decrease|rise|fall|compare|compared|versus|much|level|levels|rate of change|over|period|during|world|bank|indicator|data|total|and|of|the|in|at|per|for|to|by'
  const keep = (t) => !has(t, ignore)
  const terms = plan.terms.filter(keep)
  const cn = parts(country).filter(keep)
  const names = parts(indicator.replace(/\(years\)$/i, '')).filter(keep)
  if (!names.length || !cn.length || !has(terms.join(' '), cn.join(' '))) return false
  const wanted = terms.filter((t) => !cn.includes(t))
  return (
    wanted.length === names.length &&
    wanted.slice().sort().join(' ') === names.slice().sort().join(' ')
  )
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
    const [[country, name, id]] = rows
    requireData(
      rows.length === 2 &&
        [country, name, id].every((x) => typeof x === 'string' && x.length <= 150) &&
        indicatorMatch(p, country, name),
    )
    const [a, b] = rows.map(([c, n, i, t, value], j) => {
      requireData(c === country && n === name && i === id && t === p.years[j] && numeric([value]))
      return value
    })
    answer =
      country +
      ' · ' +
      name +
      ' moved from ' +
      fmt(a) +
      ' in ' +
      y +
      ' to ' +
      fmt(b) +
      ' in ' +
      end +
      '.'
    evidence.push(
      'Difference in published units ' +
        sign(b - a) +
        '.' +
        (a > 0 ? ' Relative change ' + sign(100 * (b / a - 1)) + '%.' : ''),
    )
    notes.push(
      'These are endpoints of the World Bank’s compiled annual series ' +
        id +
        '. The two values cannot establish a continuous trend or its cause. Check rounding against the saved values.',
    )
    checks = ['Compare definitions, revisions and interim observations against national releases.']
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
    const omitted = [],
      secondary = [],
      differ = []
    const clean = rows.filter(([d, a, b, deficit, source, table], i) => {
      requireData(
        d === date(Date.UTC(y, p.month - 1, i + 1)) && numeric([a, b, deficit]) && a >= 0 && b > 0,
      )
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
    const gaps = [1, 2].map((index, i) => {
      const [a, b] = groups.map((g) => avg(g.map((r) => r[index])))
      evidence.push(['Available supply', 'Demand'][i] + ': ' + fmt(a) + ' → ' + fmt(b) + ' MW')
      return b - a
    })
    answer =
      'Mean evening peak forecasts changed by ' +
      sign(gaps[0]) +
      ' MW for available supply and ' +
      sign(gaps[1]) +
      ' MW for demand, second period minus first.'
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
    if (omitted.length) {
      notes.push('Excluded inconsistent deficits in MW on ' + omitted.join(', ') + '.')
      const [a, b] = [1, 2].map(
        (i) => avg(rows.slice(cut).map((r) => r[i])) - avg(rows.slice(0, cut).map((r) => r[i])),
      )
      evidence.push(
        'Including inconsistent days as printed gives ' +
          sign(a) +
          ' MW for supply and ' +
          sign(b) +
          ' MW for demand.',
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
          ' MW.',
      )
    }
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
export function recordURL(locator) {
  const ref = locator.split(' · ')[0]
  return /^(?:api\.worldbank\.org\/v2\/country\/[A-Z]{3}\/indicator\/[A-Z0-9.]+\?date=\d{4}:\d{4}&format=json|apps\.irs\.gov\/pub\/epostcard\/990\/xml\/\d{4}\/\d{4}_TEOS_XML_\d{2}[A-Za-z]\.zip|www\.smard\.de\/(?:en\/downloadcenter\/download-market-data\/|app\/chart_data\/\d+\/DE\/\d+_DE_hour_\d+\.json)|fred\.stlouisfed\.org\/graph\/fredgraph\.csv\?id=[A-Z0-9,]+|epoch\.ai\/data\/charts\/[a-z0-9-]+\/[a-z0-9_-]+\.csv|elalambique\.net\/datos\/apagones-une\.csv|www\.cibercuba\.com\/apagones\/sen\/partes\/(?:\d{4}\/\d\d\/\d\d\/original\.json)?)$/.test(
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
