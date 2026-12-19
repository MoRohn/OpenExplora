import { createHash } from 'node:crypto'
export const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
export const layout = {
  scope: 'private authorized local trial/1',
  model: 'OpenExplora source pointer/1',
  processor: 'FNV words/96',
  adapter: null,
  recipe: 'distill/1',
  runtime: 'float32/1',
  position: 'unordered',
  mask: 'all prefix',
  heads: 1,
}
export const words = (s) => [...new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])]
export function embed(text) {
  const v = Array(96).fill(0)
  for (const word of words(text)) {
    let h = 2166136261
    for (const ch of word) h = Math.imul(h ^ ch.codePointAt(0), 16777619)
    v[(h >>> 0) % 96] += (h < 0 ? -1 : 1) * (/\d/.test(word) ? 2 : 1)
  }
  const n = Math.hypot(...v) || 1
  return v.map((x) => Math.fround(x / n))
}
export const dot = (x, y) => x.reduce((s, v, i) => s + v * y[i], 0)
export function logits(q, { k, v }) {
  const z = k.map((key) => 12 * dot(q, key)),
    max = Math.max(...z)
  const ex = z.map((x) => Math.exp(x - max)),
    total = ex.reduce((s, x) => s + x, 0)
  return v[0].map((_, j) => v.reduce((s, row, i) => s + (row[j] * ex[i]) / total, 0))
}
export const winner = (row) => row.indexOf(Math.max(...row))
export function study(docs) {
  const keys = [embed('unknown insufficient unrelated')],
    ids = [0],
    starts = [0],
    queries = [keys[0]],
    held = [embed('unrelated')]
  for (const [i, d] of docs.entries()) {
    const pieces = d.text.match(/[^\n]{1,260}/g)?.slice(0, 60) || []
    if (!pieces.length) throw Error('Empty source')
    starts.push(keys.length)
    const title = d.label + ' ' + pieces[0].slice(0, 120)
    for (const piece of pieces) {
      keys.push(embed(d.label + ' ' + piece))
      ids.push(i + 1)
    }
    const samples = [
      ...new Set(
        [
          pieces[0],
          pieces.at(-1),
          pieces.find((x) => /\d/.test(x)),
          pieces.find((x) => /except|missing|invalid|unless|only/i.test(x)),
        ].filter(Boolean),
      ),
    ]
    held.push(embed('Identify the evidence for ' + title))
    for (const line of samples) {
      const terms = words(line)
        .filter((x) => x.length > 2)
        .slice(0, 11)
      for (const role of [
        'Which record establishes',
        'Check the exception to',
        'Compare limits for',
      ])
        queries.push(embed(role + ' ' + d.label + ' ' + terms.join(' ')))
    }
  }
  return { keys, ids, starts, queries, held, classes: docs.length + 1 }
}
export function fullPrefix(data) {
  return {
    k: data.keys,
    v: data.ids.map((i) => Array.from({ length: data.classes }, (_, j) => +(i === j) * 7)),
  }
}
export function qualify(data, artifact) {
  const raw = fullPrefix(data)
  const compare = (prefix) => data.held.map((q) => winner(logits(q, prefix)))
  const teacher = compare(raw),
    student = compare(artifact)
  const hits = (a) => a.filter((x, i) => i === x).length
  const reloadError = Math.max(
    ...data.held.flatMap((q, i) =>
      logits(q, artifact).map((v, j) => Math.abs(artifact.validation[i][j] - v)),
    ),
  )
  return {
    teacher: hits(teacher),
    student: hits(student),
    n: teacher.length,
    reloadError,
    usable:
      reloadError < 1e-4 &&
      hits(student) >= hits(teacher) &&
      hits(student) >= 0.8 * teacher.length &&
      artifact.bytes < artifact.fullBytes,
  }
}
