// Each intact rim or base is unique within its class. Loose body sherds need
// not represent additional vessels. Counts are synthetic and local to one room.
export const storerooms = [
  // Room, loose sherds, whole jars, separate rims, separate bases, catalog minimum
  ['A', 32, 1, 6, 3, 7],
  ['B', 41, 0, 5, 4, 5],
  ['C', 67, 3, 7, 2, 10],
  ['D', 26, 2, 3, 1, 5],
  ['E', 79, 1, 9, 6, 10],
  ['F', 38, 4, 4, 4, 8],
  ['G', 56, 2, 8, 3, 10],
  ['H', 55, 1, 3, 7, 8],
  ['I', 33, 0, 2, 4, 4],
  ['J', 87, 2, 6, 9, 11],
  ['K', 43, 3, 2, 5, 8],
  ['L', 64, 0, 9, 4, 9],
  ['M', 37, 2, 5, 5, 7],
  ['Earlier', 48, 2, 4, 8, 10],
  ['Later', 96, 1, 8, 6, 9],
]
const catalog = (count) => ({
  kind: 'Table',
  label: 'Jar inventory · ' + count + ' rooms',
  locator: 'Synthetic excavation · imported pottery',
  text: [
    'Room,Sherds,Whole,Rims,Bases,Minimum',
    ...storerooms.slice(0, count).map((row) => row.join(',')),
  ].join('\n'),
})

const port = {
  subject: 'Archaeology',
  title: 'Did pottery imports double?',
  note: 'Ancient port · 15 storerooms',
  art: 'amphora',
  question:
    'Did twice as many pottery fragments mean twice as many imported jars? Derive a formula for the minimum jar count in each storeroom.',
  prompt:
    'Learn the catalog rule from seven simulated storerooms. Test it on three more before comparing two periods at the port.',
  next: 'Examine five more rooms',
  followup:
    'Revise the rule using the first ten inventories. Check five unseen rooms, including earlier and later deposits with 48 and 96 sherds.',
  sources: [
    catalog(10),
    {
      kind: 'Field note',
      label: 'Excavation protocol',
      locator: 'Fictional port · sealed storerooms',
      text: 'Each row describes one deposit of imported jars. Sherds counts all loose fragments. Whole jars are separate. Rims and Bases count complete surviving rims and bases from broken jars, one of each per jar. Any rim could belong to the same jar as any one base. Body fragments need not add another jar. Minimum is the smallest number of jars consistent with the finds. Earlier and Later label two deposits from successive periods. The other rooms are reference collections. The survey cannot measure trade volume directly.',
    },
  ],
  more: catalog(15),
}

const thermal = {
  subject: 'Materials engineering',
  title: 'Which heat shield stays cooler?',
  note: 'Reentry · 8 paired tests',
  art: 'shield',
  question:
    'Does a ceramic coating lower the peak temperature behind a heat shield? Is the paired difference sensitive to a single observation?',
  prompt:
    'Compare simulated coated and bare tiles under the same heat pulse. Check how much each pair changes the answer.',
  next: 'Check a second batch',
  followup:
    'Repeat with eight fresh pairs under the same conditions. Check whether the direction survives every single omission.',
  sources: [
    {
      kind: 'Table',
      label: 'Tile pairs · synthetic',
      locator: 'Thermal bench · batch A',
      text: 'Pair,Bare (°C),Coated (°C)\nA1,182,170\nA2,176,166\nA3,190,176\nA4,171,160\nA5,183,170\nA6,187,175\nA7,194,182\nA8,180,280',
    },
    {
      kind: 'Field note',
      label: 'Heat pulse protocol',
      locator: 'Synthetic lab study',
      text: 'Each row is a different pair of tiles exposed to the same heat pulse. The two probes record peak temperature on the protected side. Lower is cooler. Keep all measurements, including unusual values. A second batch uses fresh tiles and probes.',
    },
  ],
  more: {
    kind: 'Table',
    label: 'New pairs · synthetic',
    locator: 'Thermal bench · batch B',
    text: 'Pair,Bare (°C),Coated (°C)\nB1,178,164\nB2,183,172\nB3,192,180\nB4,185,172\nB5,180,171\nB6,176,165\nB7,195,183\nB8,189,175',
  },
}

const kelp = {
  subject: 'Marine biology',
  title: 'Do more young fish live in kelp?',
  note: '18 dives · 3 depths',
  art: 'kelp',
  question:
    'Do divers count more juvenile fish in kelp than over bare rock? Compare the survey as a whole and at each depth.',
  prompt:
    'Compare equal-area dives in two habitats. Check whether the depth of the dives changes the pattern.',
  next: 'Run a balanced survey',
  followup:
    'Compare a fresh set of dives with three plots per habitat at every depth. Look for agreement between the pooled and depth-specific results.',
  sources: [
    {
      kind: 'Table',
      label: 'Fish counts · synthetic',
      locator: 'Coastal survey · first expedition',
      text: 'Dive,Habitat,Juveniles per plot,Depth\nK1,Kelp,27,5 m\nK2,Kelp,30,5 m\nK3,Kelp,31,5 m\nK4,Kelp,29,5 m\nK5,Kelp,33,5 m\nR1,Rock,32,5 m\nK6,Kelp,16,15 m\nK7,Kelp,18,15 m\nK8,Kelp,20,15 m\nR2,Rock,19,15 m\nR3,Rock,20,15 m\nR4,Rock,21,15 m\nK9,Kelp,6,25 m\nR5,Rock,7,25 m\nR6,Rock,8,25 m\nR7,Rock,8,25 m\nR8,Rock,10,25 m\nR9,Rock,7,25 m',
    },
    {
      kind: 'Field note',
      label: 'Dive protocol',
      locator: 'Synthetic ecology study',
      text: 'Each dive covers a distinct 100 square meter plot for ten minutes. Divers count juveniles once. Vegetation can affect visibility. The surveys cannot establish a causal effect on survival.',
    },
  ],
  more: {
    kind: 'Table',
    label: 'Balanced counts · synthetic',
    locator: 'Coastal survey · second expedition',
    text: 'Dive,Habitat,Juveniles per plot,Depth\nK10,Kelp,28,5 m\nK11,Kelp,31,5 m\nK12,Kelp,31,5 m\nR10,Rock,32,5 m\nR11,Rock,33,5 m\nR12,Rock,31,5 m\nK13,Kelp,17,15 m\nK14,Kelp,19,15 m\nK15,Kelp,18,15 m\nR13,Rock,18,15 m\nR14,Rock,20,15 m\nR15,Rock,22,15 m\nK16,Kelp,5,25 m\nK17,Kelp,7,25 m\nK18,Kelp,6,25 m\nR16,Rock,9,25 m\nR17,Rock,7,25 m\nR18,Rock,8,25 m',
  },
}

export const featuredStudies = [port, thermal, kelp]

// Only compare against a named, shipped table. Never infer missing IDs from a
// gap in a visitor's own naming convention.
export function coverageNotice(source) {
  const reference = featuredStudies
    .flatMap((s) => [s.sources[0], s.more])
    .find((x) => x.label === source.label && x.locator === source.locator)
  if (!reference) return ''
  const keys = (text) =>
    text
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.split(',')[0].trim())
  const original = keys(reference.text),
    current = new Set(keys(source.text))
  const missing = original.filter((k) => !current.has(k))
  return missing.length
    ? 'Missing from the original sample: ' +
        missing.join(', ') +
        '. Only submitted rows will be checked.'
    : ''
}

export function studyInputs(study, followup = false) {
  const sources = study.sources.slice()
  if (followup) sources[0] = study.more
  return { question: study.question, sources: structuredClone(sources) }
}

// Match saved records too. Edited questions, metadata or measurements are ordinary runs.
export function studyStage({ question, sources }) {
  const study = featuredStudies.find((s) => s.question === question)
  if (!study || sources.length !== study.sources.length) return
  const followup = sources[0].text === study.more.text
  const expected = followup ? [study.more, ...study.sources.slice(1)] : study.sources
  if (expected.every((source, i) => Object.entries(source).every(([k, v]) => sources[i][k] === v)))
    return { study, followup }
}
