// A bounded experiment with a separate observation channel. Geometry, text
// and the controller never receive the closed outcome vector.
import { createHash } from 'node:crypto'
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length)
const span = (xs) => Math.max(...xs) - Math.min(...xs)
const ensure = (ok, why) => {
  if (!ok) throw Error(why)
}
function csv(line) {
  const row = []
  let col = '',
    quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted) {
      if (c !== '"') col += c
      else if (line[i + 1] === '"') {
        col += '"'
        i++
      } else {
        quoted = false
        ensure(i === line.length - 1 || line[i + 1] === ',', 'Check the quoted CSV field.')
      }
    } else if (c === ',') {
      row.push(col.trim())
      col = ''
    } else if (c === '"') {
      ensure(!col, 'Quote the entire CSV field.')
      quoted = true
    } else col += c
  }
  ensure(!quoted, 'Keep each record on one line.')
  return row.concat(col.trim())
}
function number(v) {
  ensure(
    /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(v) && Math.abs(+v) <= 1e12,
    'Use finite numbers, or ? for an unreviewed outcome.',
  )
  return +v
}
export function parseInquiry(sources) {
  const first = sources[0]?.text?.trim() || ''
  const structured = /^"?(?:Sample|Design|Passage)"?,/i.test(first)
  if (!structured) {
    const rows = sources.flatMap((s, source) =>
      s.text
        .split(/\r?\n/)
        .map((text, i) => ({
          id: source + 1 + '.' + (i + 1),
          source,
          line: i + 1,
          title: s.label?.trim().slice(0, 160) || 'Source ' + (source + 1),
          text: text.trim(),
        }))
        .filter((x) => x.text),
    )
    ensure(
      rows.length >= 8 && rows.length <= 96 && rows.every((r) => r.text.length <= 4000),
      'Supply 8–96 passages, one per line, up to 4,000 characters each.',
    )
    return {
      kind: 'papers',
      rows,
      answers: rows.map(() => null),
      head: ['Passage', 'Document', 'Text', 'Required'],
      sign: 1,
    }
  }
  ensure(sources.length === 1, 'Use one reviewed inquiry table at a time.')
  const [head, ...lines] = first.split(/\r?\n/).map(csv)
  const kind = { sample: 'signals', design: 'designs', passage: 'papers' }[head[0].toLowerCase()]
  ensure(
    lines.length >= 8 &&
      lines.length <= 96 &&
      head.every((x) => x && x.length <= 100) &&
      new Set(head.map((x) => x.toLowerCase())).size === head.length,
    'Use 8–96 rows with unique column names.',
  )
  ensure(
    kind === 'papers'
      ? head.join(',').toLowerCase() === 'passage,document,text,required'
      : kind === 'signals'
        ? head.length >= 3 && head.length <= 42 && /^confirmed$/i.test(head.at(-1))
        : head.length >= 4 &&
          head.length <= 42 &&
          /^cost(?: |$)/i.test(head[1]) &&
          /^(minimize|maximize) .+/i.test(head.at(-1)),
    'Use Sample, measurements, Confirmed or Design, Cost, measurements, Maximize outcome or Passage,Document,Text,Required.',
  )
  const sign = kind === 'designs' && /^minimize /i.test(head.at(-1)) ? -1 : 1
  const answers = [],
    ids = new Set(),
    keys = new Set()
  const rows = lines.map((a, i) => {
    ensure(
      a.length === head.length && a[0] && a[0].length <= 80 && !ids.has(a[0]),
      'Use a distinct ID and a complete row at line ' + (i + 2) + '.',
    )
    ids.add(a[0])
    const last = a.at(-1)
    ensure(kind === 'designs' || ['0', '1', '?'].includes(last), 'Use 1, 0 or ? for each review.')
    answers.push(last === '?' ? null : number(last))
    const row = { id: a[0], source: 0, line: i + 2 }
    if (kind === 'papers') {
      ensure(
        a[1] && a[2] && a[1].length <= 160 && a[2].length <= 4000,
        'Each passage needs a document and text.',
      )
      Object.assign(row, { title: a[1], text: a[2] })
    } else {
      row.x = a.slice(1, -1).map(number)
      if (kind === 'designs') ensure(row.x[0] >= 0, 'Resource cost cannot be negative.')
    }
    const key = hash(row.x ?? [row.title, row.text])
    ensure(
      !keys.has(key),
      'Repeated inputs at line ' +
        (i + 2) +
        '. Combine repeated measurements or distinguish the conditions.',
    )
    keys.add(key)
    return row
  })
  return { kind, head, sign, answers, rows }
}
export const menus = {
  signals: [
    'Source order',
    'Spread',
    'Outliers',
    'Dense groups',
    'Nearest confirmed',
    'Local hit rate',
    'Contrast',
    'Explore then refine',
  ],
  designs: [
    'Source order',
    'Spread',
    'Lowest cost',
    'Nearby performance',
    'Balanced coverage',
    'Local frontier',
    'Explore then refine',
    'Sparse costs',
  ],
  papers: [
    'Source order',
    'Keyword relevance',
    'Phrase match',
    'Different documents',
    'Follow references',
    'Adjacent passages',
    'New terms',
    'Evidence chain',
  ],
}
const stop = new Set(
  'who which this what how has have was with were and for from are does did the that these into than where when why can been their its not they you about there also'.split(
    ' ',
  ),
)
const tokens = (s) =>
  (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter((w) => w.length > 2 && !stop.has(w))
    .slice(0, 400)
function corpus(question, rows) {
  const query = [...new Set(tokens(question))].slice(0, 48)
  const docs = rows.map((r) => tokens(r.title + ' ' + r.text))
  const sets = docs.map((d) => new Set(d)),
    freq = new Map()
  for (const set of sets) for (const w of set) freq.set(w, (freq.get(w) || 0) + 1)
  const idf = (w) =>
    Math.log(1 + (rows.length - (freq.get(w) || 0) + 0.5) / ((freq.get(w) || 0) + 0.5))
  const avg = mean(docs.map((d) => d.length)) || 1
  const lexical = docs.map((d) =>
    query.reduce((n, w) => {
      const tf = d.filter((v) => v === w).length
      return n + (idf(w) * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * d.length) / avg))
    }, 0),
  )
  const top = Math.max(...lexical) || 1
  const score = lexical.map((x) => x / top)
  const bigrams = query.slice(1).map((t, i) => query[i] + ' ' + t)
  const phrase = docs.map((d) => {
    const s = d.join(' ')
    return bigrams.filter((b) => s.includes(b)).length / (bigrams.length || 1)
  })
  const match = sets.map((set) => query.filter((w) => set.has(w)))
  const ties = sets.map((s, i) =>
    sets.map((p, j) => {
      if (i === j) return 0
      let shared = 0
      for (const w of s) if (!query.includes(w) && p.has(w)) shared += idf(w)
      return shared / Math.max(1, Math.sqrt(s.size * p.size))
    }),
  )
  return { score, phrase, match, ties, query }
}
export function prepare(question, { kind, rows, head, sign }) {
  const n = rows.length,
    budget = Math.min(10, Math.max(3, Math.ceil(n / 4)))
  const ids = rows.map((_, i) => i)
  const base = { kind, rows, head, sign, budget, ids }
  if (kind === 'papers') {
    const c = corpus(question, rows)
    return {
      ...base,
      ...c,
      features: [
        1,
        Math.min(1, c.query.length / 12),
        new Set(rows.map((r) => r.title)).size / n,
        mean(c.score),
        Math.max(...c.phrase),
        Math.min(1, mean(rows.map((r) => r.text.length)) / 500),
      ],
    }
  }
  const columns = rows[0].x.map((_, j) => rows.map((r) => r.x[j]))
  const low = columns.map((xs) => Math.min(...xs)),
    range = columns.map(span)
  const z = rows.map((r) => r.x.map((x, j) => (x - low[j]) / (range[j] || 1)))
  const distance = z.map((a) => z.map((b) => Math.sqrt(mean(a.map((v, j) => (v - b[j]) ** 2)))))
  const density = distance.map((ds) => mean(ds.toSorted((a, b) => a - b).slice(1, 5)))
  const cost = z.map((r) => r[0])
  return {
    ...base,
    distance,
    density,
    cost,
    features: [
      1,
      Math.min(1, columns.length / 16),
      mean(density),
      span(density),
      mean(distance.map(mean)),
      kind === 'designs' ? new Set(cost).size / n : mean(columns.map((xs) => new Set(xs).size / n)),
    ],
  }
}
function priority(p, i, observed, rule) {
  if (rule === 0) return -i
  if (p.kind === 'papers') {
    const { score, phrase, rows, match, query, ties } = p
    const hits = observed.filter((v) => v.y === 1)
    const seen = observed.some((v) => rows[v.i].title === rows[i].title)
    const adjacent = hits.some((v) => Math.abs(i - v.i) === 1 && rows[v.i].title === rows[i].title)
    const anchor = hits.length ? hits : observed.slice(0, 1)
    const link = Math.max(0, ...anchor.map((v) => ties[i][v.i]))
    const fresh =
      match[i].filter((w) => !anchor.some((v) => match[v.i].includes(w))).length /
      Math.max(1, query.length)
    const key = score[i]
    return [
      0,
      key,
      key + phrase[i],
      key - 0.38 * seen,
      key + 1.4 * link,
      key + 0.7 * adjacent,
      key + 1.2 * fresh,
      key + 1.2 * link + 0.5 * fresh + 0.35 * adjacent - 0.24 * seen,
    ][rule]
  }
  const d = p.distance[i]
  const near = observed.map((v) => ({ ...v, d: d[v.i] })).sort((a, b) => a.d - b.d)
  const gap = near[0]?.d ?? p.density[i]
  if (rule === 1) return gap
  if (p.kind === 'signals') {
    const yes = near.find((o) => o.y === 1)?.d ?? 1
    const no = near.find((o) => o.y === 0)?.d ?? 1
    const rate =
      (0.2 + near.slice(0, 4).reduce((s, v) => s + v.y / (0.05 + v.d), 0)) /
      (1 + near.slice(0, 4).reduce((s, v) => s + 1 / (0.05 + v.d), 0))
    const exploit = near.some((v) => v.y === 1)
    return [
      0,
      gap,
      p.density[i],
      -p.density[i],
      exploit ? -yes : gap,
      rate + gap * 0.12,
      no - yes + 0.1 * gap,
      exploit ? rate + 0.4 * gap : gap,
    ][rule]
  }
  const cheap = 1 - p.cost[i]
  const vs = observed.map((v) => p.sign * v.y)
  const min = Math.min(...vs)
  const norm = (y) => (p.sign * y - min) / (span(vs) || 1)
  const estimate = near.length ? mean(near.slice(0, 3).map((v) => norm(v.y))) : 0
  const covered = observed.filter((v) => p.cost[v.i] <= p.cost[i])
  const best = covered.length ? Math.max(...covered.map((v) => norm(v.y))) : -0.25
  const space = Math.min(1, ...observed.map((v) => Math.abs(p.cost[i] - p.cost[v.i])))
  return [
    0,
    gap,
    cheap,
    estimate + 0.2 * gap,
    0.55 * cheap + gap + 0.3 * estimate,
    estimate - best + gap + 0.12 * cheap,
    near.length < 3 ? gap : estimate + 0.6 * gap + 0.4 * cheap,
    space + 0.2 * gap + 0.1 * cheap,
  ][rule]
}
// This is the only decision interface. It receives public descriptors and
// an explicit prefix of inspected outcomes. No future answer is available.
export function choose(p, observed, rule) {
  const used = new Set(observed.map((v) => v.i))
  let best = -Infinity,
    index
  for (const i of p.ids) {
    if (used.has(i)) continue
    const s = priority(p, i, observed, rule)
    if (s > best) {
      best = s
      index = i
    }
  }
  return index
}
export function progress(p, answers) {
  if (p.kind !== 'designs') {
    const total = answers.reduce((a, b) => a + b, 0)
    return (rows) => (total ? rows.reduce((s, v) => s + v.y, 0) / total : 0)
  }
  const low = Math.min(...answers.map((v) => v * p.sign))
  const thresholds = [...new Set(p.cost)]
  const area = (rows) =>
    mean(
      thresholds.map((c) => {
        let best = low
        for (const { i, y } of rows) if (p.cost[i] <= c) best = Math.max(best, y * p.sign)
        return best - low
      }),
    )
  const full = area(answers.map((y, i) => ({ i, y })))
  return (rows) => (full ? area(rows) / full : 0)
}
export function trials(p, answers) {
  ensure(answers.every(Number.isFinite), 'Complete the missing reviews before scoring.')
  const value = progress(p, answers)
  return menus[p.kind].map((name, rule) => {
    const path = []
    while (path.length < p.budget) {
      const i = choose(p, path, rule)
      path.push({ i, y: answers[i] })
    }
    // Post-hoc oracle normalization cannot influence any selection.
    const curve = path.map((_, j) => value(path.slice(0, j + 1)))
    return { name, path, curve, reward: mean(curve) }
  })
}
export function lesson(q, sources) {
  const d = parseInquiry(sources),
    p = prepare(q, d)
  const all = trials(p, d.answers)
  return {
    kind: p.kind,
    x: p.features,
    rewards: all.map((v) => v.reward),
    final: all.map((v) => v.curve.at(-1)),
  }
}

import weights from './inquiry-v1.json' with { type: 'json' }
import { recommendation, defaultRule } from './inquiry-policy.mjs'
const checkpoint = createHash('sha256')
  .update(JSON.stringify(weights) + '\n')
  .digest('hex')
ensure(
  checkpoint === 'c856de51efd75d1a16dfe833aed2f86e8db91bb57ebb1db35625009c018e9d72',
  'Unexpected inquiry checkpoint.',
)

export function inquiry(run, event) {
  const d = parseInquiry(run.sources),
    p = prepare(run.question, d)
  const { kind, head, sign, rows, answers } = d
  const closed = !answers.includes(null)
  const known = closed ? [] : answers.flatMap((y, i) => (y === null ? [] : [{ i, y }]))
  const rule = recommendation(weights[kind], p.features)
  const baseline = defaultRule[kind]
  const first = choose(p, known, rule)
  const start = {
    kind,
    closed,
    checkpoint,
    rule,
    baseline,
    first,
    budget: closed ? p.budget : 1,
    name: menus[kind][rule],
    control: menus[kind][baseline],
    features: p.features,
  }
  if (!run.steps.length)
    return event(
      'Locked the trial before inspecting new outcomes.',
      'Start with ' +
        rows[first].id +
        '. ' +
        (closed
          ? 'Compare all eight approaches under the same limit.'
          : 'Wait for an independent review.'),
      start,
    )
  const all = closed ? trials(p, answers) : []
  const path = closed ? all[rule].path : [{ i: first, y: null }]
  const inspected = new Set(path.map((x) => x.i))
  const targets = p.ids.filter(
    (i) =>
      answers[i] !== null &&
      (kind === 'designs'
        ? !p.ids.some(
            (j) =>
              answers[j] !== null &&
              rows[j].x[0] <= rows[i].x[0] &&
              sign * answers[j] >= sign * answers[i] &&
              (rows[j].x[0] < rows[i].x[0] || answers[j] !== answers[i]),
          )
        : answers[i] === 1),
  )
  const missed = closed ? targets.filter((i) => !inspected.has(i)) : []
  const goal =
    kind === 'designs'
      ? 'trade-off designs'
      : kind === 'signals'
        ? 'confirmed samples'
        : 'supporting passages'
  const title = closed
    ? targets.length
      ? targets.length -
        missed.length +
        ' of ' +
        targets.length +
        ' ' +
        goal +
        ' found in ' +
        p.budget +
        ' checks'
      : 'No ' + goal + ' in these reviews'
    : 'Review ' + rows[first].id + ' next'
  const next = closed
    ? missed.length
      ? 'Check the missed case ' + rows[missed[0]].id + ' before relying on the trial.'
      : 'Repeat on an independent set before changing your approach.'
    : 'Record ' +
      (kind === 'designs' ? head.at(-1).replace(/^\S+ /, '') : '1 for yes or 0 for no') +
      ' for ' +
      rows[first].id +
      ' in review.csv and submit the updated table.'
  return event(
    title,
    next,
    {
      ...start,
      head,
      rows,
      answers,
      goal,
      total: rows.length,
      targets,
      missed,
      known: known.length,
      controlFirst: choose(p, known, baseline),
      path,
      all,
    },
    true,
  )
}
