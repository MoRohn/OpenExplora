// Original synthetic two-page dossiers. Gold passage IDs assigned at authoring.
// A proxy for retrieval, never a measure of generated answers.
export const corpus = [
  [
    'dev',
    'harbor hours',
    [
      'The harbor opens at nine.',
      'Maps are free.',
      'Harbor hours exclude holidays.',
      'Tides vary.',
    ],
    [0, 2],
  ],
  [
    'dev',
    'garden entry',
    [
      'Local bus times vary.',
      'Garden entry is free.',
      'Members receive seeds.',
      'Garden entry costs extra on weekends.',
    ],
    [1, 3],
  ],
  [
    'test',
    'trail access',
    [
      'Trail access begins in May.',
      'No trail access during repairs.',
      'The cafe serves tea.',
      'Bring sturdy boots.',
    ],
    [0, 1],
  ],
  [
    'test',
    'ferry fare',
    [
      'There are six benches.',
      'Ferry fare is five dollars.',
      'Cards accepted.',
      'Children pay nothing.',
    ],
    [1, 3],
  ],
  [
    'test',
    'library loans',
    [
      'Reading room upstairs.',
      'Free parking.',
      'Library loans last two weeks.',
      'Library loans exclude maps.',
    ],
    [2, 3],
  ],
]
export function score(split, k, random = false) {
  let hits = 0,
    total = 0,
    missed = 0,
    tokens = 0,
    seed = 17
  const citations = []
  for (const [part, q, passages, gold] of corpus) {
    if (split !== part) continue
    const ranked = passages
      .map((text, id) => ({
        id,
        text,
        score: random
          ? (seed = (seed * 16807) % 2147483647)
          : q.split(' ').filter((w) => text.toLowerCase().includes(w)).length,
      }))
      .sort((a, b) => b.score - a.score)
    const keep = ranked.slice(0, k),
      ids = keep.map((x) => x.id)
    citations.push({ q, ids: ids.map((x) => 'p' + (1 + Math.floor(x / 2)) + ' ¶' + (1 + (x % 2))) })
    hits += gold.filter((i) => ids.includes(i)).length
    total += gold.length
    missed += Number(!ids.includes(gold[1]))
    tokens += keep.reduce((a, x) => a + x.text.split(/\s+/).length, 0)
  }
  return { k, recall: hits / total, missed, whitespaceTokens: tokens, citations }
}
export function experiment(i, steps, event) {
  if (!i)
    return event(
      'Full context includes every labeled passage.',
      'Try the two passages with most query terms.',
      score('dev', 4),
    )
  if (i === 1)
    return event(
      'Scored the smaller context on development pages.',
      score('dev', 2).recall === 1
        ? 'Try one passage to find the lower bound.'
        : 'Restore one passage to recover missing evidence.',
      score('dev', 2),
    )
  if (i === 2) {
    const k = steps[1].artifact.recall === 1 ? 1 : 3
    return event(
      'Checked the alternative on development pages.',
      'Freeze the shortest complete candidate and challenge it once on separate documents.',
      score('dev', k),
    )
  }
  const k = Math.min(...steps.filter((x) => x.artifact.recall === 1).map((x) => x.artifact.k))
  const baseline = score('test', 4),
    chosen = score('test', k),
    random = score('test', k, true)
  const passed =
    chosen.recall === 1 && !chosen.missed && chosen.whitespaceTokens < baseline.whitespaceTokens
  return event(
    passed
      ? 'Retrieval passed the proxy. Model quality is still untested.'
      : 'Shorter context lost evidence. Keep full context.',
    'A model trial needs fresh human-labeled documents.',
    { baseline, chosen, random, passed, seed: 17, corpus },
    true,
  )
}
// Protect qualification clauses even if they do not repeat the query.
// No labels are available to this selector.
export function passages(query, lines, policy) {
  const terms = query.toLowerCase().split(/\s+/)
  const ranked = lines
    .map((text, i) => ({
      i,
      text,
      rank: terms.filter((w) => text.toLowerCase().includes(w)).length,
    }))
    .sort((a, b) => b.rank - a.rank || a.i - b.i)
  if (policy === 'full') return lines.map((_, i) => i)
  if (policy === 'short') return ranked.slice(0, 2).map((x) => x.i)
  return ranked
    .filter(
      (x, j) =>
        j < 2 ||
        /\b(no|never|exclude\w*|except\w*|unless|only|extra|free|nothing|without|not)\b/i.test(
          x.text,
        ),
    )
    .map((x) => x.i)
}
export function comparePolicies() {
  return ['full', 'short', 'protected'].map((policy) => {
    let tokens = 0,
      retained = 0,
      needed = 0,
      exceptionsLost = 0
    const rows = corpus
      .filter((x) => x[0] === 'test')
      .map(([, query, lines, gold]) => {
        const ids = passages(query, lines, policy)
        retained += gold.filter((i) => ids.includes(i)).length
        needed += gold.length
        exceptionsLost += Number(!ids.includes(gold[1]))
        tokens += ids.reduce((n, i) => n + lines[i].split(/\s+/).length, 0)
        return { query, ids, missing: gold.filter((i) => !ids.includes(i)) }
      })
    return { policy, tokens, retained, needed, exceptionsLost, rows }
  })
}
