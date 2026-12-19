import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import {
  digest,
  layout,
  study,
  fullPrefix,
  logits,
  qualify,
  winner,
  embed,
} from '../../engine/cartridge.mjs'
import { transfer, initial } from '../../web/research-fixtures.js'
import assert from 'node:assert/strict'
const source = transfer.sources.slice(1, 6)
const data = study(source),
  out = process.argv[2]
const exec = (body) => {
  const x = spawnSync(
    process.env.OE_MUSE_HOME + '/env/bin/python',
    ['-B', 'learning/cartridge.py'],
    { input: JSON.stringify(body), encoding: 'utf8', timeout: 15000 },
  )
  if (x.status !== 0) throw Error(x.stderr)
  return JSON.parse(x.stdout)
}
const start = performance.now()
const artifact = exec(data)
const build = performance.now() - start
const sample = {
  layout,
  scope: 'OpenExplora synthetic Lark controls only',
  sources: source.map((s) => digest(s)),
  artifact,
}
const path = out + '/sample.json'
writeFileSync(path, JSON.stringify(sample) + '\n')
const cold = performance.now()
const restored = JSON.parse(readFileSync(path))
const answer = exec({ reload: restored.artifact, held: data.held })
const reload = performance.now() - cold
assert.deepEqual(answer.map(winner), artifact.validation.map(winner))
const queries = [
  'Which sensor recorded the Lark valve replacement?',
  'Find H85 register totals',
  'Daily B19 A1 A2 rows m³',
  'Which B19 quality codes use bulletin Q26?',
  'Q26 valid shutdown edition',
].map(embed)
const raw = fullPrefix(data),
  reversed = { ...artifact, v: artifact.v.slice().reverse() },
  blank = { k: [Array(96).fill(0)], v: [Array(6).fill(0)] }
const neighbor = exec(study(source.slice().reverse()))
const unrelated = exec(study([3, 4, 5, 6, 7].map((i) => initial.sources[i])))
const conflicting = exec(
  study(
    source.map((s, i) =>
      i === 4
        ? {
            ...s,
            text: 'Q26 A1 row 2 marked 0 is missing telemetry. Replaces edition 1 for these rows. Edition 2.',
          }
        : s,
    ),
  ),
)
const trained = exec({ ...data, distractor: { k: neighbor.k, v: neighbor.v } })
const join = (a, b) => ({ k: a.k.concat(b.k), v: a.v.concat(b.v) })
const strategies = {
  prefill: () => fullPrefix(study(source)),
  prefix: () => raw,
  reload: () => JSON.parse(readFileSync(path)).artifact,
  learned: () => artifact,
  none: () => blank,
  swapped: () => neighbor,
  shuffled: () => reversed,
  both: () => join(artifact, neighbor),
  reverse: () => join(neighbor, artifact),
  unrelated: () => join(artifact, unrelated),
  conflictingEdition: () => join(artifact, conflicting),
  trainedAlone: () => trained,
  trainedTogether: () => join(trained, neighbor),
  trainedReverse: () => join(neighbor, trained),
}
const results = {}
for (const [name, get] of Object.entries(strategies)) {
  const samples = []
  let picks
  for (let round = 0; round < 60; round++) {
    const t = performance.now()
    picks = queries.map((q) => winner(logits(q, get())))
    samples.push((performance.now() - t) / queries.length)
  }
  samples.sort((a, b) => a - b)
  results[name] = {
    picks,
    correct: picks.filter((v, i) => v === i + 1).length,
    p50: samples[30],
    p95: samples[56],
  }
}
const saving = results.prefix.p50 - results.reload.p50
const report = {
  build,
  reload,
  loss: artifact.loss,
  gradientNorms: artifact.norms,
  distractor: { loss: trained.loss, norms: trained.norms, seconds: trained.seconds },
  conversations: artifact.conversations,
  teacherRows: artifact.teacherRows,
  qualification: qualify(data, artifact),
  bytes: artifact.bytes,
  fullBytes: artifact.fullBytes,
  results,
  breakEven: saving <= 0 ? null : Math.ceil(build / saving),
}
writeFileSync(out + '/cartridge.json', JSON.stringify(report, null, 2) + '\n')
console.log(report)
