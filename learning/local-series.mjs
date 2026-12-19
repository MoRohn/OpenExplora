// A disposable child, with no publishing or activation path. A stopped window
// can replay its small, deterministic update from the last committed parent.
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { start, examples, evolve } from './feedback.mjs'
import { improve } from './annual.mjs'
import { trial, blank } from '../engine/annual-policy.mjs'
import { publicPolicy, checkpoint } from '../engine/outlook.mjs'
const out = process.argv[2]
const { records, parent, arms, role } = JSON.parse(readFileSync(0, 'utf8'))
const version = role === 'sensor' ? 3 : 2
const read = (name) => JSON.parse(readFileSync(join(out, '..', parent, name)))
const previous = parent ? read('replay.json') : { train: [], probe: [] }
const train = [...previous.train, ...records.slice(0, -1)].slice(-12)
const probe = [...previous.probe, records.at(-1)].slice(-24)
function rows(series) {
  const map = new Map()
  for (const xs of series)
    for (let i = 10; i < xs.length; i++) {
      const key = JSON.stringify(xs.slice(i - 10, i))
      if (!map.has(key)) map.set(key, trial(xs.slice(i - 10, i), xs[i], version))
    }
  return map
}
const training = rows(train),
  holdout = rows(probe)
for (const key of holdout.keys()) if (training.has(key)) throw Error('Overlapping series')
const { model, ...trace } = improve({
  parent: parent ? read('candidate.json') : publicPolicy(),
  train: [...training.values()],
  probe: [...holdout.values()],
  seed: parseInt(out.slice(-8), 16),
  steps: 12,
  rate: 0.025,
  freeze: version === 3 ? blank().direction.length : 0,
  arms: arms ?? undefined,
})
// Learn only in the private job. Retain its state alongside the exact
// series lineage under the same replay checksum, never in portable exports.
let feedback, successor
if (version === 3) {
  const base = publicPolicy()
  const cases = (x) => examples(x, base)
  const latest = cases(records.at(-1)),
    old = previous.probe.flatMap(cases)
  const before = previous.successor ?? start()
  const result = evolve(before, records.slice(0, -1).flatMap(cases), latest, old)
  successor = result.state
  const { state, candidateWeights, ...summary } = result
  feedback = {
    ...summary,
    priorDigest: createHash('sha256').update(JSON.stringify(before)).digest('hex'),
    probes: latest.length,
    retention: old.length,
    version: 'regret/1',
  }
}
function save(name, value) {
  const file = join(out, name)
  const content = JSON.stringify(value)
  writeFileSync(file + '.tmp', content, { mode: 0o600 })
  renameSync(file + '.tmp', file)
  return createHash('sha256').update(content).digest('hex')
}
process.stdout.write(
  JSON.stringify({
    ...trace,
    role,
    base: checkpoint,
    parent,
    training: training.size,
    probes: holdout.size,
    feedback,
    acceptedForReplay:
      trace.accepted.level || trace.accepted.direction || !!feedback?.accepted.some(Boolean),
    weights: save('candidate.json', model),
    replay: save('replay.json', { train, probe, successor }),
  }),
)
