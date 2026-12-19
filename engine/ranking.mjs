// No identifiers, answer keys or private text enter the scorer. The caller
// establishes eligibility and the lexical/vector candidate budget first.
import { words } from './cartridge.mjs'
export function combine(lexical, semantic) {
  const scores = new Map()
  for (const list of [lexical, semantic])
    list.forEach((id, i) => scores.set(id, (scores.get(id) || 0) + 1 / (60 + i)))
  return [...scores.keys()].sort((a, b) => scores.get(b) - scores.get(a))
}
export const signals = [
  'fusion',
  'lexical',
  'vector',
  'coverage',
  'specific',
  'lead',
  'pairs',
  'cosine',
  'length',
  'number',
  'prefix',
  'lexicalTail',
]
export const initial = () => signals.map((_, i) => (i === 0 ? 3 : 0))
export function slate(query, lexical, semantic, read) {
  const ids = combine(lexical, semantic)
  const tokens = words(query)
    .filter((x) => x.length > 1)
    .slice(0, 80)
  const important = tokens.filter((x) => x.length > 4)
  const numbers = tokens.filter((x) => /\d/.test(x))
  const pairs = tokens.slice(1).map((t, i) => tokens[i] + ' ' + t)
  const rank = (i) => (i < 0 ? 0 : 1 / Math.sqrt(i + 1))
  const features = ids.map((id, i) => {
    const text = read(id).slice(0, 6000).toLowerCase()
    const terms = words(text),
      all = new Set(terms),
      head = new Set(terms.slice(0, 16))
    const matched = tokens.filter((t) => all.has(t)).length
    const frac = (xs, match) => xs.filter(match).length / Math.max(xs.length, 1)
    const index = lexical.indexOf(id)
    return [
      rank(i),
      rank(index),
      rank(semantic.indexOf(id)),
      matched / Math.max(1, tokens.length),
      frac(important, (t) => all.has(t)),
      frac(tokens, (t) => head.has(t)),
      frac(pairs, (t) => text.includes(t)),
      matched / Math.sqrt(Math.max(1, terms.length * tokens.length)),
      Math.log(1 + terms.length) / 7,
      frac(numbers, (t) => all.has(t)),
      frac(important, (t) => text.includes(t.slice(0, 5))),
      index < 0 ? 0 : 1 - index / 80,
    ]
  })
  return { ids, features }
}
const score = (x, w) => x.reduce((s, v, i) => s + v * w[i], 0)
export function order(w, xs) {
  const z = xs.map((x) => score(x, w))
  return xs.map((_, i) => i).sort((a, b) => z[b] - z[a])
}
// The labels are external relevance judgements. A single sampled action is
// one proposed first source. Marginalize over the whole finite action set
// instead of estimating the policy gradient with noisy Monte Carlo draws.
export function gradient(w, { features, labels }, mode) {
  const total = labels.reduce((a, b) => a + b, 0)
  if (!total || labels.every((v) => v === labels[0])) return null
  const z = features.map((x) => score(x, w)),
    max = Math.max(...z)
  const exp = z.map((v) => Math.exp(v - max)),
    sum = exp.reduce((a, b) => a + b)
  const p = exp.map((v) => v / sum)
  const reward = p.reduce((s, x, i) => s + x * labels[i], 0)
  const g = w.map(() => 0)
  features.forEach((x, i) => {
    const advantage = mode === 'supervised' ? labels[i] / total - p[i] : p[i] * (labels[i] - reward)
    for (let j = 0; j < w.length; j++) g[j] += advantage * x[j]
  })
  return g
}
export function ndcg(labels, ideal) {
  const dcg = (xs) => xs.slice(0, 10).reduce((n, v, i) => n + v / Math.log2(i + 2), 0)
  return dcg(labels) / (dcg(ideal) || 1)
}
export const evaluateRank = (w, row) =>
  ndcg(
    order(w, row.features).map((i) => row.labels[i]),
    row.ideal,
  )
export const fresh = () => ({ w: initial(), rms: initial().fill(0), rate: 0.65 })
const average = (w, rows) =>
  rows.reduce((s, r) => s + evaluateRank(w, r), 0) / Math.max(1, rows.length)
// Meta state survives rejected windows, never the rejected ranking weights.
// Both controllers make exactly the same number of full gradient passes.
export function successor(parent, train, probe, retention, mode = 'recursive') {
  const { w, rms, rate } = structuredClone(parent)
  const adaptive = mode === 'recursive'
  let updates = 0,
    skipped = 0,
    signal = 0
  for (let epoch = 0; epoch < 12; epoch++) {
    const total = w.map(() => 0)
    for (const r of train) {
      const g = gradient(w, r, mode)
      if (!g) {
        skipped++
        continue
      }
      g.forEach((x, i) => (total[i] += x * (r.weight ?? 1)))
    }
    const norm = Math.hypot(...total)
    if (norm < 1e-10) break
    signal += norm
    updates++
    const direction = total.map((x, i) => {
      const g = x / norm
      rms[i] = 0.85 * rms[i] + 0.15 * g * g
      return adaptive ? g / Math.sqrt(rms[i] + 0.001) : g
    })
    const length = Math.hypot(...direction)
    direction.forEach((d, i) => (w[i] = Math.max(-12, Math.min(12, w[i] + (rate * d) / length))))
  }
  const prior = average(parent.w, probe),
    next = average(w, probe)
  const before = average(parent.w, retention),
    after = average(w, retention)
  const accepted = !!updates && next > prior && after >= before
  const state = {
    w: accepted ? w : parent.w,
    rms,
    rate: adaptive ? Math.min(1.5, Math.max(0.1, rate * (accepted ? 1.25 : 0.5))) : rate,
  }
  return { state, candidate: w, prior, next, before, after, updates, skipped, signal, accepted }
}
