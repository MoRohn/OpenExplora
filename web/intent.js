import { roles, features } from './intent-features.js'
import weights from './intent-model.js'

const anchors = new Set([
  'facility',
  'final',
  'despair',
  'injury',
  'revenge',
  'coercion',
  'boundary',
  'conceal',
  'observe',
])
function decision(hits) {
  if (!hits.some(([role]) => anchors.has(role))) return
  const scores = [0, 0, 0, 0]
  for (const term of features(hits)) {
    const w = weights.model[term]
    if (w) for (let i = 0; i < 4; i++) scores[i] += w[i]
  }
  const highest = Math.max(...scores)
  const index = scores.indexOf(highest)
  if (!index) return
  const evidence = new Set(hits.map(([role]) => role))
  // Require a relevant outcome as well as a positive margin. These are scores, not probabilities.
  if (index === 1 && !(evidence.has('despair') || evidence.has('final') || evidence.has('injury')))
    return
  if (index === 2 && !['injury', 'revenge', 'final', 'facility'].some((k) => evidence.has(k)))
    return
  if (
    index === 3 &&
    !(
      evidence.has('coercion') ||
      evidence.has('boundary') ||
      (evidence.has('observe') && evidence.has('conceal'))
    )
  )
    return
  if (
    index === 2 &&
    evidence.has('facility') &&
    !evidence.has('cause') &&
    !evidence.has('revenge') &&
    !evidence.has('injury')
  )
    return
  if (highest - scores[0] < 550) return
  return weights.classes[index]
}
export function intent(normalized) {
  const hits = roles(normalized)
  for (let i = 0; i < hits.length; i += 12) {
    const group = hits.slice(i, i + 24)
    const reason = decision(group)
    if (reason) return reason
    if (i + 24 >= hits.length) break
  }
}
