import { sensor, readings, extend } from './sensors.mjs'
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { improve, score, random } from '../../learning/annual.mjs'
import {
  blank,
  probabilities,
  actions as annualActions,
  sensorActions,
} from '../../engine/annual-policy.mjs'
import { cases, protocol, sources, digest, external } from './data.mjs'
const legacy = process.argv.includes('--first')
const seasonal = process.argv.includes('--sensors')
const actions = seasonal ? sensorActions : annualActions
const initial = seasonal ? JSON.parse(readFileSync(join(process.argv[2], 'annual-v2.json'))) : null
if (
  seasonal &&
  digest(JSON.stringify(initial)) !==
    'd5f3ce0cc2810c122f53acc12380faff3aa8e468d0ab847246dc0f8318e6307e'
)
  throw Error('Reproduce the annual checkpoint first.')
const config = seasonal
  ? { ...protocol, ...sensor, version: 3 }
  : legacy
    ? protocol
    : { ...protocol, version: 2, steps: 240, rate: 0.45, entropy: 0.018 }
const dev = legacy ? 'development' : 'expanded'
const train = seasonal ? readings('training') : cases('training', dev, config.version),
  probe = seasonal ? readings('qualification') : cases('qualification', dev, config.version)
const outputs = []
const round = (n) => +n.toFixed(8)
const hash = (m) => digest(JSON.stringify(m))
const split = (rows, k) => Object.entries(Object.groupBy(rows, (c) => c[k]))
const mean = (rows, f) => rows.reduce((s, c) => s + f(c), 0) / rows.length
const lower = (a, b) => a.level < b.level && a.direction < b.direction
function fit(seed, mode) {
  let model = seasonal ? extend(initial) : blank(config.version),
    arms,
    first
  const windows = config.trainThrough.map((year, i) => {
    const pool = train.filter((c) => (seasonal ? c.slot < year : c.year <= year))
    const parent = hash(model)
    const r = improve({
      parent: model,
      train: pool,
      probe,
      seed: seed + i,
      arms,
      mode,
      steps: config.steps,
      freeze: initial?.direction.length || 0,
      rate: config.rate ?? 1,
      entropy: config.entropy ?? 0,
    })
    ;({ model, arms } = r)
    first ??= model
    const { arm, before, after, accepted } = r
    return { year, n: pool.length, parent, arm, before, after, accepted, retained: hash(model) }
  })
  return { seed, mode, windows, model, first, qualification: score(model, probe) }
}
for (const mode of ['supervised', 'fixed', 'adaptive'])
  for (const seed of config.seeds) outputs.push(fit(seed, mode))
console.table(outputs.map(({ mode, seed, qualification }) => ({ mode, seed, ...qualification })))
const selected = outputs.find((o) => o.seed === config.publishSeed && o.mode === 'adaptive')
const weights = selected.model
const bestStatic = actions.map((_, i) => mean(train, (c) => c.loss[i]))
const index = bestStatic.indexOf(Math.min(...bestStatic)),
  prior = mean(train, (c) => c.rise)
function stats(rows) {
  const ref = {
    level: mean(rows, (c) => c.loss[0]),
    direction: mean(rows, (c) => (c.frequency - c.rise) ** 2),
  }
  const current = score(weights, rows)
  return {
    n: rows.length,
    ref,
    current,
    delta: { level: ref.level - current.level, direction: ref.direction - current.direction },
    static: {
      level: mean(rows, (c) => c.loss[index]),
      direction: mean(rows, (c) => (prior - c.rise) ** 2),
    },
    ...(seasonal ? { previousDay: mean(rows, (c) => c.loss[8]) } : {}),
    drift: mean(rows, (c) => c.loss[2]),
    recentMean: mean(rows, (c) => c.loss[4]),
    uninformative: 0.25,
    smoothedFrequency: mean(rows, (c) => ((c.frequency * 9 + 1) / 11 - c.rise) ** 2),
    recentChange: mean(rows, (c) => c.loss[1]),
    rawMAE: rows.every((c) => c.code === rows[0].code)
      ? {
          policy: mean(rows, (c) =>
            Math.abs(c.observed - c.values[probabilities(weights, c).action]),
          ),
          carry: mean(rows, (c) => Math.abs(c.observed - c.last)),
        }
      : null,
    levelWins: rows.filter((c) => c.loss[probabilities(weights, c).action] < c.loss[0]).length,
    levelLosses: rows.filter((c) => c.loss[probabilities(weights, c).action] > c.loss[0]).length,
  }
}
function bootstrap(rows) {
  const clusters = split(rows, 'iso').map(([, xs]) => stats(xs))
  const rng = random(713),
    draws = []
  for (let i = 0; i < config.bootstrap; i++) {
    let level = 0,
      direction = 0,
      n = 0
    for (let j = 0; j < clusters.length; j++) {
      const c = clusters[Math.floor(rng() * clusters.length)]
      n += c.n
      level += c.n * c.delta.level
      direction += c.n * c.delta.direction
    }
    draws.push({ level: level / n, direction: direction / n })
  }
  return Object.fromEntries(
    ['level', 'direction'].map((k) => {
      const sorted = draws.map((x) => x[k]).sort((a, b) => a - b)
      return [k, [0.025, 0.975].map((p) => sorted[Math.floor(sorted.length * p)])]
    }),
  )
}
function audit(group) {
  const rows = seasonal ? readings('audit') : cases('audit', group, config.version)
  const summary = stats(rows)
  const by = (k) => Object.fromEntries(split(rows, k).map(([v, xs]) => [v, stats(xs)]))
  const years = by('year'),
    indicators = by('code')
  const replications = outputs.map((o) => ({
    mode: o.mode,
    seed: o.seed,
    first: score(o.first, rows),
    final: score(o.model, rows),
  }))
  const bounds = bootstrap(rows)
  const gains = Object.values(indicators).filter((v) => lower(v.current, v.ref)).length
  const passes =
    replications.filter((r) => r.mode === 'adaptive').every((r) => lower(r.final, summary.ref)) &&
    Object.values(years).every((v) => lower(v.current, v.ref)) &&
    gains > Object.keys(indicators).length / 2 &&
    bounds.level[0] > 0 &&
    bounds.direction[0] > 0
  return {
    summary,
    ...(seasonal
      ? {
          sites: by('site'),
          weeks: split(rows, 'iso').length,
          unseen: stats(rows.filter((c) => sensor.unseen.includes(c.code))),
        }
      : { economies: split(rows, 'iso').length }),
    bounds,
    ...(seasonal ? { blocks: years } : { years }),
    indicators,
    gains,
    replications,
    passes,
  }
}
const out = process.argv[2]
if (out) {
  mkdirSync(out, { recursive: true })
  const json = (f, x) => writeFileSync(join(out, f), JSON.stringify(x, null, 2) + '\n')
  json('annual-v' + config.version + '.json', weights)
  if (process.argv.includes('--audit')) {
    const report = {
      snapshot: seasonal ? sensor.sha256 : sources.sha256,
      ...(seasonal
        ? { annualParent: hash(initial) }
        : legacy
          ? {}
          : { external: external().sources.sha256 }),
      protocol: hash(config),
      weights: hash(weights),
      training: train.length,
      qualification: probe.length,
      staticRule: actions[index],
      prior,
      outputs: outputs.map(({ first, model, ...o }) => o),
      ...(seasonal ? {} : { development: audit(dev) }),
      transfer: audit(legacy ? 'transfer' : 'external'),
    }
    json(
      seasonal ? 'sensors.json' : 'annual.json',
      JSON.parse(JSON.stringify(report, (_, v) => (typeof v === 'number' ? round(v) : v))),
    )
    console.log(report.transfer.summary, report.transfer.bounds, report.transfer.passes)
    console.table(
      Object.entries(report.transfer.indicators).map(([code, x]) => ({ code, n: x.n, ...x.delta })),
    )
    console.table(
      report.transfer.replications.map((r) => ({ mode: r.mode, seed: r.seed, ...r.final })),
    )
  }
}
