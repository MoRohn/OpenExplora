export const samples = [
  {
    title: 'Packing boxes',
    icon: 'Package',
    question:
      'Does packing the heaviest items first always use the fewest boxes? Find the smallest counterexample.',
    sources: [],
  },
  {
    title: 'Solar power',
    icon: 'Sun',
    question: 'Do my solar panels produce less on cloudy days?',
    sources: [
      {
        label: 'Roof log · example',
        text: 'Day,Cloud cover,Output (kWh)\n2026-06-01,Clear,20\n2026-06-02,Cloudy,10\n2026-06-03,Cloudy,12\n2026-06-04,Clear,24\n2026-06-05,Clear,16\n2026-06-06,Cloudy,18',
        locator: 'Sheet 1',
        kind: 'Table',
      },
      {
        label: 'Roof diary · illustrated fixture',
        locator: '00:04–00:10',
        kind: 'Fixture transcript',
        text: 'The clouds cut our rooftop solar production in half.',
      },
    ],
  },
  {
    title: 'Fact check',
    icon: 'BookOpenCheck',
    question: 'Does the new trail open in May?',
    sources: [
      {
        text: 'The new trail opens in May. Access starts at dawn.',
        label: 'Visitor guide · example',
        locator: 'p. 1',
        kind: 'Text',
      },
      {
        text: 'The new trail will not open in May. Bridge repairs must finish first.',
        label: 'Ranger bulletin · example',
        locator: 'p. 2',
        kind: 'Text',
      },
    ],
  },
  {
    title: 'Is a planet dimming this star?',
    subject: 'Astronomy',
    art: 'transit',
    question:
      'The star dims every few nights. Can we predict its next dip, and does the neighboring star rule out an instrument glitch?',
    sources: [
      {
        label: 'Twin-star photometry · synthetic',
        kind: 'Table',
        locator: 'Telescope log · 24 nights',
        text:
          'Day,Target %,Comparison %\n' +
          [
            100, 99.8, 98.1, 100.1, 100, 99.9, 98, 100.1, 99.9, 100, 97.9, 100, 100, 100.1, 98.2,
            99.9, 100, 100.2, 98, 100, 99.8, 100, 98.1, 100,
          ]
            .map((v, i) => [i + 1, v, [100, 99.9, 98.2, 100.1][i % 4]].join(','))
            .join('\n'),
      },
      {
        label: 'Observation protocol · example',
        kind: 'Field note',
        locator: 'Instrument log, §2',
        text: 'Both stars were recorded on one detector. Brightness is normalized to 100%. Look for a repeating dip below 99%. The last third is reserved for checking predictions.',
      },
    ],
  },
  {
    title: 'Can tree shade look hotter?',
    subject: 'Urban climate',
    art: 'city',
    question:
      'The city’s shaded streets look warmer in the survey. Does the pattern survive when we compare streets at the same time of day?',
    sources: [
      {
        label: 'Street readings · synthetic',
        kind: 'Table',
        locator: '12 sensor visits',
        text: 'Site,Canopy,Temperature (°C),Time\nA,Shaded,23,Morning\nB,Open,25,Morning\nC,Open,26,Morning\nD,Open,24,Morning\nE,Open,25,Morning\nF,Open,25,Morning\nG,Shaded,32,Afternoon\nH,Shaded,31,Afternoon\nI,Shaded,33,Afternoon\nJ,Shaded,32,Afternoon\nK,Shaded,32,Afternoon\nL,Open,34,Afternoon',
      },
      {
        label: 'Sampling log · example',
        kind: 'Field note',
        locator: 'Walk 2',
        text: 'Crews sampled different sites in the morning and afternoon. Equal numbers of shaded and open streets overall may conceal an uneven schedule.',
      },
    ],
  },
  {
    title: 'What does AI leave out?',
    subject: 'AI research',
    art: 'library',
    question:
      'Can a retrieval experiment cut the text sent to a local AI without losing citations or hiding exceptions?',
    sources: [],
  },
  {
    title: 'Counting coral recovery',
    subject: 'Marine ecology',
    art: 'reef',
    question:
      'Does the restored reef still have higher coral cover when we compare sites at the same depth?',
    sources: [
      {
        label: 'Reef transects · synthetic',
        kind: 'Table',
        locator: 'Dive survey',
        text: 'Plot,Treatment,Live cover (%),Depth\nN1,Restored,70,Shallow\nN2,Restored,72,Shallow\nN3,Restored,68,Shallow\nN4,Control,71,Shallow\nS1,Restored,22,Deep\nS2,Control,21,Deep\nS3,Control,25,Deep\nS4,Control,23,Deep',
      },
      {
        label: 'Diver log · example',
        kind: 'Field note',
        locator: 'Survey day 4',
        text: 'Most restoration plots were in shallow water. No pre-restoration observations were preserved. Compare within depth before inferring recovery.',
      },
    ],
  },
]
export const methods = {
  discovery: [
    'Autonomous discovery',
    'Compare rival predictions and freeze one before generating new outcomes.',
    'The built-in experiments use integer sampling or six-item packing. Only the tested domain is covered.',
  ],
  research: [
    'Deep research',
    'Trace reports through instrument identifiers to versioned daily records.',
    'Test whether a correction changes the comparison. Missing coverage and conflicting references stay unresolved.',
  ],
  transit: [
    'Light curve test',
    'Reserve the last third of the nights. Fit a repeating interval of 2–15 days to dips below 99% in the earlier records.',
    'A matching dip in a comparison star challenges the planet interpretation.',
  ],
  matched: [
    'Matched comparison',
    'Compare two groups overall, then within each condition.',
    'A reversal in every stratum would challenge the pooled result.',
  ],

  packing: [
    'Exact search',
    'Test whether first-fit decreasing always uses the fewest boxes.',
    'A valid packing with fewer boxes refutes the rule.',
  ],
  table: [
    'Measured comparison',
    'Compare group means in the supplied rows.',
    'A difference in means describes this sample only.',
  ],
  evidence: [
    'Source review',
    'Find distinct accounts and check for disagreement.',
    'An independent primary observation could settle a conflict.',
  ],
  retrieval: [
    'Retrieval experiment',
    'Reduce passage length while preserving citations.',
    'Require equal citation recall and no extra missed objections.',
  ],
}
export function infer(q, sources) {
  const text = (q + ' ' + sources.map((x) => x.text).join(' ')).toLowerCase()
  const capacity = Number(text.match(/(\d+)\s*(?:kg|kilogram)\s*(?:box|bin)/)?.[1]) || 10
  const limit = /two items|2 items|two per box/.test(text) ? 2 : 10
  const weights = (q.match(/\b\d+(?:\s*,\s*\d+){1,8}\b/)?.[0] || '')
    .split(',')
    .filter(Boolean)
    .map(Number)
  const scoped = sources[0]?.locator?.startsWith('OE1|')
  const method = scoped
    ? sources[0].locator.startsWith('OE1|measure|')
      ? 'table'
      : 'evidence'
    : /^(Cadence |Packing 6)/.test(sources[0]?.text)
      ? 'discovery'
      : sources.some((s) => /^Dataset,Window,Row,/i.test(s.text))
        ? 'research'
        : /^Day,Target %,Comparison %/i.test(sources[0]?.text)
          ? 'transit'
          : /,(Time|Depth|Condition)$/i.test(sources[0]?.text?.split('\n')[0])
            ? 'matched'
            : /box(es)?\b|packing|heaviest|first.fit|bin.pack/.test(text)
              ? 'packing'
              : /citation.*(cost|token)|retrieval experiment/.test(q)
                ? 'retrieval'
                : sources.some((s) => s.text.split('\n')[0].includes(',') && s.text.includes('\n'))
                  ? 'table'
                  : 'evidence'
  return {
    method,
    ...(method === 'discovery' ? { follow: true } : {}),
    capacity,
    limit,
    weights: scoped ? [] : weights,
    max: 6,
    group: 2,
    value: 3,
    mode: 'once',
    seconds: 60,
  }
}
