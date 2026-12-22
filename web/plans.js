import { intent, propose } from './design.js'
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
  classifier: [
    'Nearest neighbor comparison',
    'Predict unlabeled samples twice.',
    'Hold labels outside the experiment.',
  ],
  coverage: [
    'Operating hours',
    'Match hours a week apart.',
    'Only observed hours count toward the matched comparison.',
  ],
  register: [
    'Dated register',
    'Compare both periods under the applicable edition.',
    'An unresolved rule requires a conditional answer.',
  ],
  inquiry: [
    'What to check next',
    'Prioritize samples, design trade-offs or passages.',
    'Mark unknown outcomes with ?. Only complete reviews earn scores.',
  ],
  outlook: [
    'Forecast a series · experimental',
    'Predict the next reading with two specialists.',
    'Use consecutive annual or six-hour data in one unit. Backtests cannot establish a cause or guarantee future performance.',
  ],
  figure: [
    'Visual evidence',
    'Inspect two dark marks on a light background.',
    'Position alone cannot establish what a chart measures.',
  ],
  procedure: [
    'Design a test · experimental',
    'Compile a bounded comparison from the reviewed question and measured columns.',
    'Check the proposed objective, assumptions and column meanings. Unsupported inputs stop with a collection protocol.',
  ],
  handling: [
    'Packing decision',
    'Compare total box use with and without a handling limit.',
    'Test both rules on the same seven-item lists.',
  ],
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
// The review and the trusted directive use the same input contract. A proposed
// model method cannot change limits, the objective, or a protected constraint.
export const definitions = {
  classifier: [
    'A Class training table and a Sample holdout with identical feature columns',
    'All features',
    'Compare predictions for every held-out sample',
    'No scaling. Same training rows and search budget. Ties use the first row.',
    'Compare raw Euclidean nearest neighbors with the first two features and all features. Withhold accuracy until independent scoring.',
    'measurement',
  ],
  coverage: [
    'Two weeks of hourly event counts and operating flags',
    'All recorded events',
    'Change across comparable hours',
    'Keep weekday, hour and units fixed.',
    'Pair hours open in both weeks, then remove each weekday in turn.',
    'measurement',
  ],
  register: [
    'A dated register with two periods and any governing rules',
    'Include provisional readings',
    'Change in observed means',
    'Keep units, effective dates and register identifiers fixed.',
    'Compute both possible denominators. Resolve only with the applicable edition.',
    'measurement',
  ],
  inquiry: [
    '8–96 samples, designs or passages',
    'Spread, cost or keyword order',
    'How much evidence or performance each inspection recovers',
    'Hide future answers and give every approach the same number of checks.',
    'Replay complete reviews. With missing values suggest one check and wait for evidence.',
    'inquiry',
  ],
  outlook: [
    'One table of annual or six-hour readings',
    'Last reading and trailing frequency of increases',
    'Mean absolute error and Brier score · lower is better',
    'Use ten earlier readings for each prediction. Never fit on test answers.',
    'Compare each prediction with the next reading. Report both wins and failures.',
    'prediction',
  ],
  figure: [
    'One 128 × 128 plot region',
    'Two visual marks on a common vertical scale',
    'Which mark reaches higher in the crop?',
    'One mark in each half, at least eight dark pixels each. Ignore differences under four pixels.',
    'Scan both halves independently. A missing mark requires a new crop.',
    'measurement',
  ],
  procedure: [
    'Reviewed data',
    'Current practice',
    'Requested measure',
    'Keep all observations',
    'Independent check',
    'experimental',
  ],
  handling: [
    'Seven-item simulation at 14 and 15 kg',
    'Heaviest first without an item cap',
    'Boxes used on each identical list',
    'Keep capacity and weights fixed',
    'Compare constrained and unrestricted placements with exact minima',
    'optimization',
  ],
  discovery: [
    'A sampling window and rate, or a packing experiment log',
    'Fixed sampling offsets',
    'Distinct event starts detected in the worst case',
    'Keep the reading count fixed',
    'Enumerate starts at drift −1, 0 and +1. Challenge the winner with faster and irregular drift.',
    'optimization',
  ],
  packing: [
    'A capacity and an item list or size limit',
    'Heaviest first',
    'Boxes used',
    'Respect weight and item limits',
    'Check the exact packing with a second algorithm.',
    'optimization',
  ],
  transit: [
    'Daily target and comparison brightness in percent',
    'A shared detector artifact',
    'Predicted dips on reserved days',
    'Reserve the last third of observations',
    'Predict before opening the reserved days. Look for coincident control dips.',
    'prediction',
  ],
  retrieval: [
    'Built-in synthetic passage benchmark',
    'Full documents',
    'Required passages retained and whitespace tokens',
    'Lose no required evidence or exceptions',
    'Test the frozen selection on separate documents.',
    'optimization',
  ],
  research: [
    'Register, dated extracts and coverage rules',
    'Reported change',
    'Change across observed days',
    'Keep sources and denominators traceable',
    'Reconcile missing observations and corrections.',
    'explanation',
  ],
  table: [
    'Two groups and a numeric measure',
    'Observed group averages',
    'Difference of means',
    'Keep units consistent',
    'Inspect group sizes and influential rows.',
    'explanation',
  ],
  matched: [
    'Row identities, two groups, a measure and a condition',
    'Pooled difference',
    'Within-condition differences',
    'Require both groups in each condition',
    'Check the direction in every represented category.',
    'explanation',
  ],
  evidence: [
    'An account, source extract or open question',
    'Available accounts',
    'Specific agreement, conflict or missing observation',
    'Preserve original passages',
    'Check for repetition, conflicting claims and incompatible units.',
    'inquiry',
  ],
}
const numberWords = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ')
const numeric = (s) =>
  s
    .toLowerCase()
    .replace(/[–‑-]/g, ' ')
    .replace(/\b[a-z]+\b/g, (w) => (numberWords.includes(w) ? String(numberWords.indexOf(w)) : w))
export function monitor(text) {
  const t = numeric(text)
  const duration = t.match(/\b(\d+)\s*(?:minutes?|mins?)\b/)?.[1]
  const reads =
    t.match(
      /\b(\d+)\s*(?:sensor\s+)?(?:readings?|reads?|samples?|measurements?|observations?|times?|scans?)\s*(?:per|a|every|each|\/)\s*(?:minute|min)\b/,
    )?.[1] ||
    t.match(/\b(?:each|per|every) minute.{0,25}?\b(\d+) (?:readings?|samples?|times?)\b/)?.[1]
  if (
    duration &&
    reads &&
    /monitor|event|detect|sampling|sensor|signal|miss|catch|pulse|flash/.test(t)
  )
    return { minutes: +duration, reads: +reads }
  return null
}
// Selected figures from Seoul Metropolitan Government reports. Full links in the exhibit.
export const seoulEvidence = {
  version: 'seoul/1',
  publisher: 'Seoul Metropolitan Government',
  early: {
    report: 'Using a public bike becomes much easier (March 2018)',
    year: 2016,
    stations: 300,
    rides: 1611000,
  },
  later: {
    report:
      'Ttareungi Hits 250 Million Riders in Ten Years as New 3-Hour Pass Launches (November 2025)',
    stationYear: 2025,
    stationsApprox: 2800,
    rideYear: 2024,
    ridesApprox: 43850000,
  },
}
export function problemFor(q, p, sources) {
  if (p.method === 'coverage' && p.city)
    return {
      version: 'problem/1',
      request: q,
      kind: 'measurement',
      baseline: 'The service grew, but weekday and weekend use may follow the same daily pattern.',
      outcome: 'Network growth and the share of rentals by hour on weekdays and weekends.',
      fixed:
        'Use full calendar years for rental growth and complete operating days for daily patterns.',
      check:
        'Compare city reports, then divide hourly counts by total rentals for each day type. Drop one day at a time. Check weekly totals against matched operating hours.',
      needed: 'Two city reports and the selected hourly log',
      assumptions: 'Weekdays include holidays. Timing alone cannot identify the purpose of a ride.',
      uncertainty:
        'These records do not establish changes in traffic, emissions or individual habits.',
      stop: 'Finish four checks within ' + p.seconds + ' seconds.',
    }
  if (p.method === 'procedure') {
    const proposal = propose(q, sources, p)
    const { baseline, fixed, outcome, check, issue } = proposal
    return {
      version: 'problem/2',
      request: q,
      proposal,
      kind: proposal.goal,
      baseline,
      fixed,
      outcome,
      check,
      assumptions:
        issue || 'Check column meanings, units, row identity and independence before starting.',
      uncertainty: 'Conclusions apply only under the reviewed assumptions.',
      stop: 'One bounded comparison within ' + p.seconds + ' seconds. Stop on a failed check.',
    }
  }
  const [needed, baseline, outcome, fixed, check, kind] = definitions[p.method]
  const study = p.method === 'discovery' && sources[0]?.text.startsWith('Packing 6')
  const cap = p.method === 'handling' || study
  const required =
    cap &&
    (p.required ??
      /\b(must|mandatory|required|binding|cannot exceed|safety rule|no more than)\b/i.test(q))
  const timing = p.method === 'discovery' && !study
  const head = sources[0]?.text.match(/^Cadence (\d+) × (\d+)/)
  const schedule = timing
    ? p.schedule || (head ? { minutes: +head[1], reads: +head[2] } : monitor(q))
    : null
  return {
    version: 'problem/1',
    request: q,
    kind,
    baseline: cap
      ? required
        ? 'Heaviest first with up to three items'
        : 'Heaviest first without an item cap'
      : baseline,
    outcome: cap ? 'Fewest boxes over the same seven-item lists' : outcome,
    fixed: cap
      ? required
        ? 'Three items per box is mandatory. Compare only compliant placements.'
        : 'The three-item cap is optional. Count all boxes used.'
      : fixed,
    check: cap ? definitions.handling[4] : check,
    needed,
    required: !!required,
    schedule,
    minimumGain: timing ? (p.gain ?? 1) : null,
    assumptions: timing
      ? 'One event per minute in one discrete slot. Test all starting slots. Offsets are zero-based.'
      : cap
        ? 'Every eligible seven-item list counts once at each capacity. This is a simulation.'
        : null,
    stop: 'Stop after the planned checks or the time limit of ' + p.seconds + ' seconds.',
    uncertainty: sources.length
      ? 'Reviewed extracts can omit context.'
      : 'No external measurements supplied.',
  }
}
export function prepared(input) {
  const { question: q, plan: p, sources } = input
  const plan = { ...p, brief: true }
  const design = problemFor(q, plan, sources)
  if (plan.method === 'discovery' && !design.schedule && !sources[0]?.text.startsWith('Packing 6'))
    throw Error(
      'Describe the number of minutes and readings per minute or supply a packing experiment log.',
    )
  if (design.schedule) {
    const { minutes, reads } = design.schedule
    if (
      !Number.isInteger(minutes) ||
      minutes < 3 ||
      minutes > 6 ||
      !Number.isInteger(reads) ||
      reads < 1 ||
      reads > 12
    )
      throw Error('This simulation supports 3–6 minutes and 1–12 readings per minute.')
    const header = 'Cadence ' + minutes + ' × ' + reads
    if (sources[0]?.text.split('\n')[0] !== header) {
      const original = sources.filter((x) => x.kind !== 'Simulation setup')
      return {
        ...input,
        plan,
        sources: [
          {
            kind: 'Simulation setup',
            label: 'Reviewed timing assumptions',
            locator: 'Problem review',
            text: header + '\n' + design.assumptions,
          },
          ...original,
        ],
      }
    }
  }
  return { ...input, plan }
}

export function infer(q, sources) {
  const text = (q + ' ' + sources.map((x) => x.text).join(' ')).toLowerCase()
  const capacity = Number(text.match(/(\d+)\s*(?:kg|kilogram)\s*(?:box|bin)/)?.[1]) || 10
  const limit = /two items|2 items|two per box/.test(text)
    ? 2
    : /(?:three|3)[ -]items?/.test(text)
      ? 3
      : 10
  const weights = (q.match(/\b\d+(?:\s*,\s*\d+){1,8}\b/)?.[0] || '')
    .split(',')
    .filter(Boolean)
    .map(Number)
  const scoped = sources[0]?.locator?.startsWith('OE1|')
  const timing = /^(Cadence |Packing 6)/.test(sources[0]?.text)
    ? null
    : monitor(q) || sources.map((s) => monitor(s.text)).find(Boolean)
  const handling =
    !/\b(?!14\b|15\b)\d+\s*(kg|kilograms?)\b/i.test(q) &&
    /\b(pack|packing|boxes|box|bins)\b/i.test(q) &&
    /\b(3|three)[ -](items?|per|pieces?)\b/i.test(q) &&
    /cap|limit|fewer|save|mandatory|required|must|per box|handling/i.test(q)
  const header = sources[0]?.text?.trim().split(/\r?\n/)[0].replaceAll('"', '') || ''
  const lines = sources.reduce(
    (n, s) => n + s.text.split(/\r?\n/).filter((t) => t.trim()).length,
    0,
  )
  const dated =
    !scoped &&
    sources.some((x) => /^Register,As of,Period,Row,[^,]+,Status\r?\n/i.test(x.text.trim()))
  const inquiry =
    !scoped &&
    (/^(?:Sample,.+,Confirmed|Design,Cost[^,]*,.+,(?:Maximize|Minimize) [^,]+|Passage,Document,Text,Required)$/i.test(
      header,
    ) ||
      (lines >= 8 &&
        lines <= 96 &&
        !header.includes(',') &&
        /which passages|trace (the )?supporting evidence|find supporting passages|which sources support/i.test(
          q,
        )))
  const method =
    sources.some((s) => /^Class,/.test(s.text)) &&
    sources.some((s) => /^Sample,/.test(s.text)) &&
    /nearest[ -]?neighbou?r|classifier|1[- ]?nn/i.test(q)
      ? 'classifier'
      : /^Date,Hour,[^,]+,Operating$/.test(header)
        ? 'coverage'
        : sources[0]?.kind === 'Plot region'
          ? 'figure'
          : !scoped &&
              sources.length === 1 &&
              /^(Year|Hour),[^,\n]+\r?\n/i.test(sources[0].text) &&
              /forecast|backtest|predict|next (year|six|reading)/i.test(q)
            ? 'outlook'
            : dated
              ? 'register'
              : inquiry
                ? 'inquiry'
                : !scoped && intent(q)
                  ? 'procedure'
                  : scoped
                    ? sources[0].locator.startsWith('OE1|measure|')
                      ? 'table'
                      : 'evidence'
                    : /^(Cadence |Packing 6)/.test(sources[0]?.text)
                      ? 'discovery'
                      : timing
                        ? 'discovery'
                        : handling
                          ? 'handling'
                          : sources.some((s) => /^Dataset,Window,Row,/i.test(s.text))
                            ? 'research'
                            : /^Day,Target %,Comparison %/i.test(sources[0]?.text)
                              ? 'transit'
                              : /,(Time|Depth|Condition)$/i.test(sources[0]?.text?.split('\n')[0])
                                ? 'matched'
                                : /box(es)?\b|packing|heaviest|first.fit|bin.pack/.test(text)
                                  ? 'packing'
                                  : /citation.*(cost|token)|retrieval experiment|(?:token|compute|cheaper|shorter|less context).*(?:citation|evidence|passage|exception)|(?:citation|evidence).*(?:token|compute|cheaper)/i.test(
                                        q,
                                      )
                                    ? 'retrieval'
                                    : sources.some(
                                          (s) =>
                                            s.text.split('\n')[0].includes(',') &&
                                            s.text.includes('\n'),
                                        )
                                      ? 'table'
                                      : 'evidence'
  return {
    method,
    ...(timing ||
    method === 'classifier' ||
    method === 'coverage' ||
    method === 'register' ||
    method === 'inquiry' ||
    method === 'outlook' ||
    method === 'handling' ||
    method === 'procedure'
      ? { brief: true }
      : {}),
    ...(method === 'discovery' ? { follow: true, ...(timing ? { schedule: timing } : {}) } : {}),
    capacity,
    limit,
    weights: method === 'packing' ? weights : [],
    max: 6,
    group: 2,
    value: 3,
    mode: 'once',
    seconds: 60,
  }
}

// An explicitly versioned, evidence-free plan. Never promote search guesses
// to citations or imply that a source confirmed a result.
export function researchOutline(question) {
  const q = question
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[?!.]+$/, '')
  const subject = q
    .replace(
      /^(?:how (?:do|does|can|could|will)|what (?:is|are|was|were)|why (?:do|does|did)|can|could|does|do|will|should)\s+/i,
      '',
    )
    .slice(0, 170)
  const compare = q.match(
    /(?:compare\s+|between\s+)?(.{1,75}?)\s+(?:vs\.?|versus|compared (?:to|with)|rather than)\s+(.{1,75})$/i,
  )
  const effect = subject.match(
    /^(.{1,80}?)\s+(?:affects?|change[sd]?|influence[sd]?|increase[sd]?|decrease[sd]?|lower[sd]?|raise[sd]?|reduce[sd]?|improve[sd]?|causes?)\s+(.{1,80})$/i,
  )
  let test =
    'Define one observable outcome for “' +
    subject +
    '”. Specify where and when to measure it, then find a baseline from the same setting.'
  let challenge =
    'Look for a case where the expected pattern is absent. Check how the outcome was measured before comparing the two cases.'
  if (compare) {
    test =
      'Compare “' +
      compare[1] +
      '” and “' +
      compare[2] +
      '” against the same goal. Use the same time period, units and population.'
    challenge =
      'Change the most uncertain assumption and check whether the preferred option changes.'
  } else if (effect) {
    test =
      'Track “' +
      effect[2] +
      '” with and without “' +
      effect[1] +
      '”. Compare the change from the same starting point in each group.'
    challenge =
      'Check whether the difference began before the proposed cause. Repeat with comparable groups and rule out changes in measurement.'
  } else if (
    /\b(energy|electricity)\b/i.test(q) &&
    /\b(clean|affordable|renewable|unlimited)\b/i.test(q)
  ) {
    test =
      'Set an hourly electricity demand target for one region. Compare available generation with demand after storage losses, including the longest supply gap.'
    challenge =
      'Compare delivered cost per MWh and life-cycle emissions at the same reliability. Repeat for a low-output year and include transmission and backup costs.'
  } else if (/\b(when|history|origin|first|earliest)\b/i.test(q)) {
    test =
      'Build a timeline for “' +
      subject +
      '”. Separate the date of the event from the dates of publication and later retellings.'
    challenge =
      'Trace the earliest account back to a dated primary record. Look for independent records that would move the date or challenge the attribution.'
  }
  return { title: 'How to investigate this question', test, challenge }
}
