// A visual decision controls which half is inspected first. A separate
// whole-plane scan checks the decision before any comparison is released.
export function plane(text) {
  if (!/^[A-Za-z0-9+/]{21846}==$/.test(text)) throw Error('Expected a 128 × 128 monochrome sample.')
  const pixels = Buffer.from(text, 'base64')
  if (pixels.length !== 16384 || pixels.toString('base64') !== text)
    throw Error('Invalid luminance plane')
  return pixels
}
function endpoint(pixels, offset) {
  for (let y = 0; y < 128; y++) {
    const row = pixels.subarray(y * 128 + offset, y * 128 + offset + 64)
    if (row.some((v) => v < 96)) return y
  }
  return null
}
export function ground(text) {
  const p = plane(text)
  const rows = [null, null],
    areas = [0, 0]
  for (let i = p.length - 1; i >= 0; --i) {
    if (p[i] >= 96) continue
    const half = (i >> 6) & 1
    rows[half] = i >> 7
    areas[half]++
  }
  const [a, b] = rows
  const choice = areas.some((n) => n < 8) || Math.abs(a - b) < 4 ? 'C' : a < b ? 'A' : 'B'
  return { rows, areas, choice }
}
export function figure(r, event) {
  const text = r.sources[0].text
  const proposal = r.plan.policy?.action || 'C'
  if (!r.steps.length) {
    const side = proposal === 'A' ? 0 : proposal === 'B' ? 1 : null
    const y = side === null ? null : endpoint(plane(text), 64 * side)
    return event(
      side === null
        ? 'Check whether the two marks can be compared.'
        : 'Inspect the ' + (side ? 'right' : 'left') + ' mark first.',
      'Scan both regions independently and check for missing or tied marks.',
      { side, y, proposal },
    )
  }
  const { rows, areas, choice } = ground(text)
  const expected = [endpoint(plane(text), 0), endpoint(plane(text), 64)]
  if (rows.some((n, i) => n !== expected[i])) throw Error('Pixel checks disagree')
  const title =
    choice === 'C'
      ? 'The crop needs clearer evidence.'
      : 'The ' + (choice === 'A' ? 'left' : 'right') + ' mark reaches higher.'
  const next =
    choice === 'C'
      ? 'Supply two distinct marks with a common scale and at least four pixels of separation.'
      : 'Check the scale, denominator and collection period before interpreting the heights.'
  return event(
    title,
    next,
    { choice, rows, areas, proposal, correct: r.plan.policy ? choice === proposal : null },
    true,
  )
}
