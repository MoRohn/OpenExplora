// Both policies see ten ordered readings, never an identifier, date or target.
export const actions = [
  'Last value',
  'One-year change',
  'Long drift',
  'Recent drift',
  'Three-year mean',
  'Half reversal',
  'Median change',
  'Damped recent drift',
]
export const sensorActions = [
  ...actions,
  'Yesterday at this hour',
  'Blend with yesterday',
  'Half of yesterday’s change',
  'Two-day midpoint',
]
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
const abs = Math.abs
const clip = (x) => Math.max(-3, Math.min(3, x))
export function context(xs, version = 2) {
  if (xs.length !== 10 || !xs.every((x) => Number.isFinite(x) && abs(x) <= 1e15))
    throw Error('Expected ten finite measurements.')
  const last = xs[9],
    delta = xs.slice(1).map((x, i) => x - xs[i])
  const scale = mean(delta.map(abs))
  const rel = delta.map((x) => x / (scale || 1)),
    recent = rel.slice(-3)
  const a = rel[8],
    b = rel[7],
    drift = mean(rel),
    local = mean(recent)
  const oscillation = mean(rel.slice(1).map((x, i) => abs(x - rel[i])))
  const frequency = mean(delta.map((x) => +(x > 0)))
  const flat = mean(delta.map((x) => +(x === 0)))
  const median = [...rel].sort((x, y) => x - y)[4]
  const features = [
    1,
    drift,
    abs(drift),
    local,
    abs(local),
    a,
    abs(a),
    b,
    abs(b),
    a - b,
    abs(a - b),
    oscillation,
    mean(recent.map(abs)),
    frequency * 2 - 1,
    flat,
    +(a === 0),
    +(a * b < 0),
    Math.sign(a),
    Math.sign(b),
    median,
    abs(median),
    Math.sign(last),
    +(scale === 0),
    +(last === 0),
    abs(local - drift),
    Math.sign(a) * oscillation,
    Math.sign(a) * abs(drift),
    Math.sign(a) * abs(local),
    mean(recent.map(Math.sign)),
  ].map(clip)
  if (version >= 2) {
    // Distinguish steady motion, alternating errors, repeated values and
    // isolated jumps. Interactions let the same change mean different things.
    const sign = Math.sign(a)
    const reversal = mean(rel.slice(1).map((v, i) => +(v * rel[i] < 0)))
    const consistency = 1 - abs(drift)
    const spur = abs(a) - mean(rel.slice(0, 8).map(abs))
    const distance = clip((last - mean(xs)) / (scale || 1))
    const spread = mean(rel.map((x) => abs(x - median)))
    const jump = Math.max(...rel.map(abs))
    features.push(
      ...[
        +(frequency === 1),
        +(frequency === 0),
        +(flat === 1),
        +(a * b > 0),
        +(a === b),
        +(abs(a) < 0.05),
        +(abs(drift) > 0.95),
        +(abs(drift) < 0.25),
        +(abs(local) < 0.25),
        +(jump > 4),
        abs(a - median),
        abs(a - local),
        spread,
        distance,
        abs(distance),
        reversal * 3,
        a * reversal,
        sign * reversal,
        local * reversal,
        abs(a) * reversal,
        abs(a) * consistency,
        abs(local) * consistency,
        sign * consistency,
        sign * flat,
        sign * spread,
        a * consistency,
        local * consistency,
        drift * consistency,
        Math.sign(drift) * abs(a),
        Math.sign(local) * abs(a),
        Math.sign(drift) * abs(local),
        Math.sign(median) * oscillation,
        sign * spur,
        Math.sign(a - median),
        mean(rel.slice(-4).map(abs)) - mean(rel.slice(0, 5).map(abs)),
        Math.sign(local) * abs(drift),
        Math.sign(local) * oscillation,
        abs(a) * oscillation,
        abs(b) * oscillation,
        oscillation ** 2,
        abs(a - b) * abs(drift),
        Math.sign(drift) * abs(drift) ** 4,
      ].map(clip),
    )
  }
  const moves = [0, a, drift, local, -(2 * a + b) / 3, -a / 2, median, local / 2]
  if (version === 3) {
    // Six-hour slots. The current hour next day is four slots away.
    const lag = (xs[6] - last) / (scale || 1),
      prior = (xs[2] - last) / (scale || 1)
    const shift = rel[5],
      earlier = rel[1]
    const repeat = mean(rel.slice(4).map((v, i) => abs(v - rel[i])))
    const relative = clip(scale / Math.max(1e-8, abs(last)))
    features.push(
      ...[
        1,
        lag,
        abs(lag),
        prior,
        abs(prior),
        shift,
        abs(shift),
        earlier,
        Math.sign(lag),
        Math.sign(prior),
        Math.sign(shift),
        Math.sign(earlier),
        repeat,
        abs(shift - earlier),
        lag * repeat,
        shift * repeat,
        lag * relative,
        +(shift * earlier > 0),
        +(lag * prior > 0),
        +(lag * shift > 0),
        relative,
        relative * abs(a),
        relative * abs(lag),
        relative * oscillation,
        relative * Math.sign(a),
        Math.sign(a) * repeat,
        +(last === 0),
        +(last < 0),
        +xs.every(Number.isInteger),
        +(scale === 0),
        oscillation,
        oscillation ** 2,
        a,
        b,
        abs(a),
        abs(b),
        local,
        abs(local),
        drift,
        abs(drift),
        frequency,
        flat,
        Math.sign(a),
        Math.sign(b),
        median,
        abs(median),
        +(a === 0),
        abs(a - b),
        Math.sign(a) * oscillation,
        Math.sign(a) * abs(drift),
        Math.sign(a) * abs(local),
      ].map(clip),
    )
    moves.push(lag, lag / 2, shift / 2, (lag + prior) / 2)
  }
  return { features, frequency, scale, last, values: moves.map((v) => last + v * scale) }
}
export function trial(history, observed, version = 2) {
  const c = context(history, version)
  if (!Number.isFinite(observed) || abs(observed) > 1e15) throw Error('Invalid observation.')
  const loss = c.values.map((v) => {
    const e = abs(observed - v)
    return e ? e / (c.scale + e) : 0
  })
  return { ...c, observed, loss, rise: +(observed > c.last) }
}
export function blank(version = 2) {
  const row = () => context(Array(10).fill(0), version).features.map(() => 0)
  return { level: (version === 3 ? sensorActions : actions).map(row), direction: row() }
}
function dot(w, x) {
  let z = 0
  for (let j = 0; j < x.length; j++) z += x[j] * w[j]
  return z
}
export function probabilities(model, c) {
  const z = model.level.slice(0, c.values.length).map((w) => dot(w, c.features)),
    max = Math.max(...z)
  const exp = z.map((v) => Math.exp(v - max)),
    sum = exp.reduce((a, b) => a + b)
  const p = 1 / (1 + Math.exp(-dot(model.direction, c.features)))
  return { mix: exp.map((v) => v / sum), action: z.indexOf(max), p }
}
export function predict(model, history, version = 2) {
  const c = context(history, version),
    { action, p } = probabilities(model, c)
  return {
    method: sensorActions[action],
    value: c.values[action],
    increase: +p.toFixed(8),
    carry: c.last,
    frequency: c.frequency,
  }
}
