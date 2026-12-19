import { samples } from './plans.js'

export const cadence = {
  subject: 'Discovery · the invisible signal',
  question:
    'Ten readings a minute for six minutes often miss a brief event. Can the same number of readings catch it more reliably?',
  sources: [
    {
      label: 'Sampling contract',
      kind: 'Synthetic protocol',
      locator: 'Monitor A · v1',
      text: 'Cadence 6 × 10\nOne event in one integer slot per minute. Start anywhere. At zero drift it repeats in the same slot. Read once per block with the same offset throughout each minute. Minutes equal block width in slots.',
    },
    {
      label: 'Bench note',
      kind: 'Distractor',
      locator: 'Optics log · C',
      text: 'A weak detector can miss faint flashes. Increasing sensitivity also amplifies noise.',
    },
    {
      label: 'Motion study',
      kind: 'Analogy',
      locator: 'TU Delft · Sampling §3.4 · paraphrase',
      text: 'A rotating wheel appears stationary when regular flashes illuminate it at the same phase of every revolution.',
    },
    {
      label: 'Arrival log',
      kind: 'Distractor',
      locator: 'Counter B · v2',
      text: 'Rare arrivals depress the event count, even with a sensitive instrument. Check frequency before changing the detector.',
    },
  ],
}
export const discrepancy = {
  subject: 'Discovery · when packing fails',
  question:
    'The same greedy rule fails at different rates across our trials. Which differences will persist on other inputs?',
  sources: [
    {
      label: 'OpenExplora · randomized searches',
      kind: 'Experiment log',
      locator: 'docs/measurements.json · holdout · 2026-12-18T23:27:43.087Z',
      text: 'Packing 6\ncapacityKg,limit,listsThroughSix,firstFailureSize,successfulSearchesOf100\n7,10,1715,6,3\n8,10,3002,6,3\n9,10,5004,6,6\n8,3,3002,6,70',
    },
    samples[4].sources[0],
    cadence.sources[2],
    samples[4].sources[1],
  ],
}
