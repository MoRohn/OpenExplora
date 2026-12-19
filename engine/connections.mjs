// Domain-neutral evidence relationships. Search suggests a pair. Only a
// reproducible test on original inputs can produce a successor.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual as equal } from 'node:util'
import { stratify } from './field.mjs'
const sha = (s) => createHash('sha256').update(s).digest('hex')
const unique = (a) => [...new Set(a)]
const overlap = (a, b) => a.filter((x) => b.includes(x))
const disjoint = (a, b) => a.length && b.length && !overlap(a, b).length
const norm = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const common = new Set(
  'and are this that these those for with from when what which whose while does have will can could how why was were after before under about report result also reported showed found measured recorded there into other using our their than data over each group per through first second not never without more less new study sample example would did should same'.split(
    ' ',
  ),
)
const aliases = new Map(
  'output production yield generation|temperature temp thermal|closed shut closure blocked|opens opened open opening|load workload burden|failure failures errors error|sensor detector instrument|rate frequency cadence|decrease decreased fell decline lower dropped reduced|increase increased higher rose grew raised|coverage completeness retention|missing omitted absent lost'
    .split('|')
    .flatMap((g) => g.split(' ').map((w) => [w, g.split(' ')[0]])),
)
const terms = (s) =>
  unique(
    norm(s)
      .split(' ')
      .filter((w) => w.length > 2 && !common.has(w) && /\p{L}/u.test(w))
      .map((w) => aliases.get(w) || w),
  ).slice(0, 36)
const ids = (s) =>
  unique(
    (s.match(/\b[a-z]{1,14}[-_]?[0-9]{2,}(?:[-_][\w]+)*\b|\b10\.\d{4,9}\/[\w.\/-]+/gi) || []).map(
      (x) => x.toLowerCase(),
    ),
  ).slice(0, 12)
const dates = (s) => unique(s.match(/\b(?:19|20)\d\d(?:-\d\d-\d\d)?\b/g) || [])
const usable = (s) =>
  s &&
  !['Prior computation', 'Derived table', 'Simulation setup', 'Correction'].includes(s.kind) &&
  !s.locator.startsWith('OE1|')
// Retain original line numbers when matching a measurement in a CSV to prose.
function cellClaims(source) {
  const [header, ...lines] = source.text.trim().split(/\r?\n/)
  const cols = header.split(',')
  if (cols.length < 2 || cols.length > 8) return []
  const column = cols.findIndex((c) => /\([a-zA-Z%°µ/]+\)$/.test(c))
  if (column < 1) return []
  const unit = cols[column].split('(').at(-1).slice(0, -1)
  return lines.slice(0, 160).flatMap((raw, i) => {
    const row = raw.split(',')
    if (
      row.length !== cols.length ||
      !ids(row[0]).length ||
      !/^[-+]?\d+(?:\.\d+)?$/.test(row[column])
    )
      return []
    return [
      {
        raw,
        pos: i + 2,
        words: terms(header + ' ' + raw),
        ids: ids(row[0]),
        dates: dates(raw),
        values: [[Number(row[column]), unit]],
        negative: false,
      },
    ]
  })
}
function claims(source) {
  if (!usable(source)) return []
  const cells = cellClaims(source)
  if (cells.length) return cells
  return source.text
    .split(/\n|(?<=[.!?])\s+/)
    .slice(0, 160)
    .flatMap((text, i) => {
      const raw = text.trim().slice(0, 600)
      if (raw.length < 9 || raw.split(',').length >= 3) return []
      const measures = [...raw.matchAll(/(-?\d+(?:\.\d+)?)\s*(%|[a-zµ°]+(?:\/[a-z]+)?)/gi)].filter(
        (m) => !/[a-z]/i.test(raw[m.index - 1] || '') && !common.has(m[2].toLowerCase()),
      )
      return [
        {
          raw,
          pos: i + 1,
          words: terms(raw),
          ids: ids(raw),
          dates: dates(raw),
          values: measures.map((m) => [+m[1], m[2]]),
          negative:
            /\b(?:no|not|never|denied|cannot|closed|blocked|shut|false|failed|isn't|wasn't)\b/i.test(
              raw,
            ),
        },
      ]
    })
}
function align(a, b) {
  if (a.raw === b.raw || disjoint(a.ids, b.ids) || disjoint(a.dates, b.dates)) return
  const same = overlap(a.ids, b.ids),
    shared = overlap(a.words, b.words).filter((w) => !same.includes(w))
  const action =
    overlap(a.words, b.words).includes('open') || overlap(a.words, b.words).includes('closed')
  const opposite =
    (a.words.includes('open') && b.words.includes('closed')) ||
    (a.words.includes('closed') && b.words.includes('open'))
  const units = a.values.map((x) => x[1]),
    units2 = b.values.map((x) => x[1])
  const comparable = a.values.length === 1 && b.values.length === 1 && units[0] === units2[0]
  const diff = comparable && a.values[0][0] !== b.values[0][0]
  const identity =
    (same.length && shared.length >= 1) ||
    (shared.length >= 3 &&
      shared.length / Math.max(1, Math.min(a.words.length, b.words.length)) >= 0.55)
  if (!identity || (!disjoint(units, units2) && norm(a.raw) === norm(b.raw))) return
  const anchor = unique([...same, ...shared])
    .slice(0, 5)
    .join(' · ')
  const detail = { left: a.raw, right: b.raw, positions: [a.pos, b.pos], anchor }
  if (disjoint(units, units2))
    return {
      ...detail,
      kind: 'units',
      reason: 'The sources use different units. No numerical comparison was made.',
      next: 'Check the original scale, measurement basis and conversion.',
    }
  const disagreement = diff || opposite || a.negative !== b.negative
  if (!disagreement && !comparable && !same.length && !action) return
  const reason = diff
    ? 'Reported values differ (' +
      a.values[0][0] +
      ' versus ' +
      b.values[0][0] +
      ' ' +
      units[0] +
      '). Verify dates and definitions.'
    : disagreement
      ? 'The accounts appear to disagree. Check the scope of each statement.'
      : comparable
        ? 'Both extracts report the same value. They may share an origin.'
        : 'These passages share an identifier or a reported event. Verify their relationship.'
  return {
    ...detail,
    kind: disagreement ? 'conflict' : 'lead',
    reason,
    next:
      'Find a dated primary observation for ' +
      anchor +
      ' and check whether the accounts describe the same conditions.',
  }
}
function rows(s) {
  if (!usable(s)) return
  const [head, ...lines] = s.text.trim().split(/\r?\n/)
  const header = head.split(',')
  if (
    header.length < 2 ||
    header.length > 4 ||
    lines.length < 4 ||
    lines.length > 500 ||
    header.some((x) => !x.trim()) ||
    unique(header).length !== header.length
  )
    return
  const cells = lines.map((l) => l.split(','))
  if (
    cells.some(
      (row) =>
        row.length !== header.length || row.some((x) => !x || x.trim() !== x || x.includes('"')),
    )
  )
    return
  const keys = cells.map((x) => x[0])
  if (unique(keys).length !== keys.length) return
  return {
    header,
    cells,
    identity: sha(JSON.stringify([head.split(',')[0], keys.toSorted()])),
    keys,
  }
}
function compareTable(text) {
  const src = { text }
  const result = stratify({ sources: [src], steps: [{}] }, (x, y, data) => data)
  return result?.pooled && result.matched?.every((x) => Number.isFinite(x.delta)) ? result : null
}
function pair(a, b) {
  const x = rows(a),
    y = rows(b)
  if (!x || !y) return
  const context = (s) => s.label + ' ' + s.locator
  if (x.header.length === 3 && y.header.length === 2 && x.identity === y.identity) {
    const shared = overlap(ids(context(a)), ids(context(b)))
    const specific = x.keys.every((k) => /^[\w.-]{6,}$/.test(k) && /\d/.test(k) && /[a-z]/i.test(k))
    if (
      (!specific && !shared.length) ||
      disjoint(dates(context(a)), dates(context(b))) ||
      disjoint(ids(context(a)), ids(context(b)))
    )
      return
    if (!shared.length && (!specific || /^(?:id|row|date|day|index)$/i.test(x.header[0]))) return
    if (x.header.includes(y.header[1]) || y.cells.some((row) => /^[-+]?\d+(\.\d+)?$/.test(row[1])))
      return
    const lookup = new Map(y.cells.map((row, i) => [row[0], { value: row[1], row: i + 2 }]))
    const text = [
      [...x.header, y.header[1]],
      ...x.cells.map((row) => [...row, lookup.get(row[0]).value]),
    ]
      .map((row) => row.join(','))
      .join('\n')
    if (text.length > 30000 || !compareTable(text)) return
    const report = {
      kind: 'join',
      anchor: shared.join(', ') || x.header[0],
      reason:
        'Matched all ' +
        x.keys.length +
        ' unique ' +
        x.header[0] +
        ' keys to ' +
        y.header[1] +
        '. No rows were dropped.',
      next: 'Confirm that both extracts use the same population and time window. Key identity is inferred.',
      rows: x.keys.map((k, i) => [k, i + 2, lookup.get(k).row]),
    }
    return {
      method: 'matched',
      report,
      sources: [
        {
          label: 'Linked observations',
          kind: 'Derived table',
          locator: 'Inferred key · ' + x.header[0].slice(0, 80),
          text,
          sha256: sha(text),
        },
      ],
    }
  }
  if (
    x.header.length === 4 &&
    y.header.length === 4 &&
    compareTable(b.text)?.reversed &&
    compareTable(a.text)
  ) {
    return {
      method: 'matched',
      sources: [a],
      report: {
        kind: 'method',
        anchor: x.header[3],
        reason:
          'A verified reversal under ' +
          y.header[3] +
          ' suggests testing the pooled gap within ' +
          x.header[3] +
          '. Only the current table supplies values.',
        next: 'Check for other differences between the groups. A reversal cannot show causation.',
      },
    }
  }
}
export function relation(a, b) {
  if (!usable(a) || !usable(b) || (a.sha256 && a.sha256 === b.sha256) || a.text === b.text) return
  const test = pair(a, b)
  if (test) return test
  const left = claims(a),
    right = claims(b)
  let lead
  for (const x of left.slice(0, 40))
    for (const y of right.slice(0, 40)) {
      const report = align(x, y)
      if (!report) continue
      const item = { method: 'evidence', sources: [a, b], report }
      if (report.kind === 'conflict') return item
      lead ??= item
    }
  return lead
}
export function questionSource(question) {
  return {
    text: question,
    kind: 'Open question',
    label: 'Original request',
    locator: 'Question',
    sha256: sha(question),
  }
}
export function answerLead(question, s) {
  const from = questionSource(question)
  if (!usable(s)) return
  for (const candidate of claims(s)) {
    const shared = overlap(ids(question), candidate.ids)
    const words = overlap(terms(question), candidate.words).filter((x) => !shared.includes(x))
    if (
      disjoint(dates(question), candidate.dates) ||
      !shared.length ||
      !words.length ||
      !candidate.values.length
    )
      continue
    const report = {
      kind: 'observation',
      anchor: shared[0],
      left: from.text,
      right: candidate.raw,
      positions: [0, candidate.pos],
      reason:
        'A new observation identifies ' +
        shared[0] +
        ' and reports ' +
        candidate.values[0].join(' ') +
        '. Its scope still needs confirmation.',
      next: 'Check the observation period and instrument against a second independent source.',
    }
    return { method: 'evidence', sources: [s], report }
  }
}
export function connected(inputs, question) {
  const [a, b] = inputs.map((x) => x.source)
  const test = b ? relation(a, b) : answerLead(question, a)
  if (!test || !['join', 'method', 'conflict', 'observation'].includes(test.report.kind))
    throw Error('No eligible connection')
  return { ...test, lineage: { version: 'connection/1', inputs, report: test.report } }
}
export function verifyConnection(r) {
  const l = r.lineage
  if (
    r.visibility !== 'local' ||
    r.assembly ||
    !r.series ||
    ![1, 2].includes(l.inputs.length) ||
    (l.inputs.length === 2 &&
      (l.inputs[0].run !== r.series.root || l.inputs[0].run === l.inputs[1].run)) ||
    (l.inputs.length === 1 && l.inputs[0].run === r.series.root) ||
    l.inputs.some(
      (x) =>
        x.access !== 'local' ||
        !Number.isInteger(x.position) ||
        x.position < 0 ||
        x.position >= 10 ||
        !/^[a-f0-9-]{36}$/.test(x.run) ||
        !/^[a-f0-9]{64}$/.test(x.record) ||
        x.source.text.length > 30000 ||
        sha(x.source.text) !== x.source.sha256,
    )
  )
    throw Error('Invalid connection references')
  const test = connected(l.inputs, r.question)
  if (
    !equal(test.sources, r.sources) ||
    !equal(test.lineage, l) ||
    r.plan.method !== test.method ||
    r.series.reason !== test.report.reason
  )
    throw Error('Connection differs from source evidence')
  return { verified: true, version: l.version, inputs: l.inputs.length }
}
export function features(s) {
  const table = rows(s)
  const items = claims(s)
  if (table)
    return [
      'keys:' + table.identity,
      ...(table.header.length === 4 ? ['structure:condition'] : []),
      ...unique(items.flatMap((x) => x.ids.map((k) => 'id:' + k))).slice(0, 160),
    ]
  return unique([
    ...items.flatMap((x) => x.ids.map((k) => 'id:' + k)),
    ...items.flatMap((x) => x.words.filter((w) => w.length >= 4).map((w) => 'term:' + w)),
  ]).slice(0, 72)
}
