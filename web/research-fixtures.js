// Synthetic, dated source snapshots. Expectations belong in the evaluator.
export function reading(
  label,
  text,
  kind = 'Field note',
  locator = 'Synthetic archive · 2025-03-01',
) {
  return { label, text, kind, locator }
}
export function sheet(batch, periods, before, after, unit = 'kWh') {
  return reading(
    'daily',
    [
      'Dataset,Window,Row,' + unit,
      ...[before, after].flatMap((values, i) =>
        values.map((n, j) => [batch, periods[i], j + 1, n].join(',')),
      ),
    ].join('\n'),
    'Table',
    'Daily register · ' + batch,
  )
}
export const correction = reading(
  'v2',
  'E72 W0 rows 2 and 7 marked 0 are missing telemetry. Replaces edition 1 for these rows. Edition 2.',
  'Correction',
  'Synthetic archive · 2025-04-01',
)
export const initial = {
  title: 'The missing days',
  subject: 'Deep research · first visit',
  icon: 'FileSearch',
  question:
    'A clip says the Atlas update increased rooftop solar production at Juniper School by 20%. Does the evidence support that, and what changed since I last checked?',
  sources: [
    reading(
      'clip',
      'Atlas update raises rooftop solar output by 20 percent at Juniper school',
      'Fixture transcript',
      '00:04–00:10 · 2025-03-01',
    ),
    reading(
      'reprint',
      'Rooftop solar output up 20 percent with Atlas update at Juniper school, story from clip',
    ),
    reading(
      'blog',
      'Solar output at Juniper school after Atlas update 20 percent improvement per that video',
    ),
    reading('log', 'Juniper school meter M17. Atlas build applied between windows W0 and W1.'),
    reading(
      'export',
      'M17 register totals in E72. Calendar windows W0 and W1 have ten daily records each, 100 and 120 kWh.',
    ),
    reading('v1', 'E72 zero codes count as measured days. Edition 1.'),
    reading('offscope', 'E73 considers 0 a valid shutdown in all rows. Corrected edition 3.'),
    sheet('E72', ['W0', 'W1'], [12, 0, 13, 14, 12, 12, 0, 13, 12, 12], Array(10).fill(12)),
  ],
}
export const revised = {
  ...initial,
  subject: 'Deep research · return visit',
  sources: [...initial.sources, correction],
}
export const transfer = {
  title: 'Shutdown or missing?',
  subject: 'Transfer · water monitoring',
  icon: 'FileSearch',
  question: 'At Lark pumping station, did throughput rise after the valve replacement?',
  sources: [
    reading(
      'bulletin',
      'Lark pumping station reports higher throughput after valve replacement.',
      'Fixture transcript',
      '00:10–00:14 · 2025-05-02',
    ),
    reading(
      'install',
      'Lark pumping station sensor H85 recorded the valve replacement between A1 and A2.',
    ),
    reading('registry', 'H85 register totals in B19. A1 and A2 cover four days each.'),
    sheet('B19', ['A1', 'A2'], [4, 0, 4, 4], [4, 4, 4, 4], 'm³'),
    reading('crosswalk', 'B19 quality codes use bulletin Q26.'),
    reading('service', 'Q26 considers 0 a valid shutdown in all rows. Edition 1.'),
    reading('other', 'Q27 A1 row 2 marked 0 is missing telemetry. Edition 2.'),
  ],
}
