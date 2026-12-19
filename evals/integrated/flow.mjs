export function register(days = 2, pad = 0) {
  const window = ['FirstQuarter2025', 'SecondQuarter2025']
  return {
    question: 'Firth station flow',
    sources: [
      'Firth station sensor T43 recorded flow in FirstQuarter2025 and SecondQuarter2025.' +
        ' Archive copy.'.repeat(pad),
      'T43 readings in G83. FirstQuarter2025 and SecondQuarter2025.',
      [
        'Dataset,Window,Row,L',
        ...window.flatMap((w, j) =>
          Array.from({ length: days }, (_, i) =>
            ['G83', w, i + 1, (j ? 3 : i === 1 ? 0 : 6).toFixed(6)].join(','),
          ),
        ),
      ].join('\n'),
      'G83 coverage flags refer to notice C44.',
      'C44 considers 0 a valid shutdown in all rows. Edition 1.',
      'C44 FirstQuarter2025 row 2 marked 0 is missing telemetry. Replaces edition 1 for these rows. Edition 2.',
    ].map((text, i) => ({
      text,
      kind: 'Text',
      locator: 'Test',
      label: ['log', 'catalog', 'data', 'index', 'legend', 'correction'][i],
    })),
  }
}
