import { tasks } from './research-set.mjs'
import { discover, calculate, indexSources } from '../engine/research.mjs'
import { contextFor } from '../engine/context.mjs'
import { qualify } from '../engine/learning.mjs'
import { observe } from '../engine/observe.mjs'
import { spec } from '../engine/model.mjs'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus, totalmem } from 'node:os'
import { hash } from '../engine/record.mjs'
const result = {
  protocol: 'research/1',
  host: { cpu: cpus()[0].model, bytes: totalmem(), node: process.version },
  code: hash(readFileSync('engine/research.mjs')),
  rows: [],
  models: [],
  qualification: qualify(),
  badPolicy: qualify('drop-all-zeros'),
}
const sum = (a) => a.reduce((s, x) => s + x, 0)
const median = (a) => a.sort((a, b) => a - b)[Math.floor(a.length / 2)]
const round = (n) => +n.toFixed(3)
const modes = {
  direct: {},
  learned: { learn: true },
  fixedQuery: { learn: true, adapt: false },
  noRerank: { learn: true, rerank: false },
  noCompression: { learn: true, compress: false },
}
const covers = (gold, ids) => gold.every((i) => ids.includes(i))
function decision(t, a, ids) {
  if (!covers(t.gold, ids)) return false
  if (t.direction === 'unknown')
    return a.status === (t.name === 'conflict' ? 'conflict' : 'unavailable')
  return (
    a.current?.percent === t.percent &&
    a.current.groups.every((g, i) => g.n === t.counts[i]) &&
    a.cause.includes('cannot')
  )
}
for (const task of tasks) {
  const { d, name, gold } = task
  const current = observe({ ...d, steps: [{}], plan: { method: 'evidence' } })
  const row = {
    name,
    corpus: hash(JSON.stringify(d)),
    gold,
    existing: current.observation,
    bytes: Buffer.byteLength(JSON.stringify(d.sources)),
    variants: {},
  }
  const indexTimes = []
  for (let j = 0; j < 21; j++) {
    const t = performance.now(),
      index = indexSources(d.sources)
    indexTimes.push(performance.now() - t)
    if (!j)
      row.smoke = index
        .find('Atlas OR update OR solar OR output OR 20')
        .slice(0, 3)
        .map((i) => d.sources[i].label)
    index.close()
  }
  row.medianIndexMs = round(median(indexTimes))
  for (const [mode, options] of Object.entries(modes)) {
    const index = indexSources(d.sources),
      cold = [],
      warm = []
    let trace, answer, context
    for (let i = 0; i < 21; i++)
      for (const reused of [true, false]) {
        const start = performance.now()
        trace = discover(d.question, d.sources, options, reused ? index : undefined)
        answer = calculate(d.sources, trace)
        context = contextFor(d, trace.selected, answer, options.compress)
        ;(reused ? warm : cold).push(performance.now() - start)
      }
    index.close()
    row.variants[mode] = {
      supported: decision(task, answer, context.ids),
      answer: answer.current?.percent ?? answer.status,
      counts: answer.current?.groups.map((x) => x.n),
      found: trace.found,
      selected: context.ids,
      foundGold: gold.filter((i) => trace.found.includes(i)).length,
      selectedGold: gold.filter((i) => context.ids.includes(i)).length,
      contextBytes: Buffer.byteLength(context.instruction),
      searches: trace.log.length,
      repeated: trace.log.length - new Set(trace.log.map((x) => x.q)).size,
      coldMs: round(median(cold)),
      warmMs: round(median(warm)),
    }
    if (mode === 'learned') row.route = trace.log
  }
  result.rows.push(row)
}
result.summary = {}
for (const mode of Object.keys(modes)) {
  const rows = result.rows.map((r) => r.variants[mode])
  const supported = rows.filter((x) => x.supported).length
  const cold = round(sum(rows.map((x) => x.coldMs)))
  result.summary[mode] = {
    supported,
    selected: sum(rows.map((x) => x.selectedGold)),
    searches: sum(rows.map((x) => x.searches)),
    coldMs: cold,
    warmMs: round(sum(rows.map((x) => x.warmMs))),
    bytes: sum(rows.map((x) => x.contextBytes)),
    msPerSupported: supported ? round(cold / supported) : null,
  }
}
const getReport = (name) => JSON.parse(readFileSync('docs/research-' + name + '.json'))
for (const file of ['all', 'reader', 'assisted']) {
  const path = 'docs/learning/' + file + '.json'
  if (!existsSync(path)) continue
  const snapshot = JSON.parse(readFileSync(path))
  if (snapshot.spec.sha256 !== spec.sha256) throw Error('Stale Glimmer report')
  const records = snapshot.trials.filter((x) => x.action === 'reader')
  if (records.length !== tasks.length) throw Error('Incomplete Glimmer comparison')
  for (const which of ['first', 'last']) {
    const rows = records.map((r, i) => {
      const t = tasks[i],
        answer = r.attempts?.at(which === 'first' ? 0 : -1)?.answer
      const correct = answer?.direction === t.direction
      const caveat = answer?.cause === 'unknown'
      const citations = answer && covers(t.gold, answer.refs)
      return { answer, correct, caveat, citations }
    })
    result.models.push({
      type: spec.name,
      mode: file + ' · ' + which,
      n: rows.length,
      valid: rows.filter((x) => x.answer).length,
      correct: rows.filter((x) => x.correct).length,
      caveat: rows.filter((x) => x.caveat).length,
      requiredCitations: rows.filter((x) => x.citations).length,
      supported: rows.filter((x) => x.correct && x.caveat && x.citations).length,
      // Timing covers the full call including any revision.
      ms: sum(records.map((x) => x.ms)),
    })
  }
}
if (process.argv.includes('--history'))
  for (const type of ['smol-unconstrained', 'smol', 'olmo']) {
    const raw = getReport(type)
    for (const mode of new Set(raw.rows.map((x) => x.mode))) {
      const rows = raw.rows.filter((x) => x.mode === mode)
      const all = rows.filter((x) => x.correct && x.caveat && x.citations)
      result.models.push({
        type,
        mode,
        n: rows.length,
        valid: rows.filter((x) => x.answer).length,
        correct: rows.filter((x) => x.correct).length,
        caveat: rows.filter((x) => x.caveat).length,
        requiredCitations: rows.filter((x) => x.citations).length,
        supported: all.length,
        read: sum(rows.map((x) => x.coverage)),
        input: sum(rows.map((x) => x.input)),
        output: sum(rows.map((x) => x.output)),
        ms: sum(rows.map((x) => x.ms)),
        peakProcessBytes: raw.peakRSS,
      })
    }
  }
const mini = getReport('mini')
result.retrieval = {
  targets: sum(tasks.map((x) => x.gold.length)),
  ...Object.fromEntries(
    ['fixed', 'dense', 'rrf'].map((mode) => [
      mode,
      sum(mini.rows.map((r) => r.gold.filter((i) => r[mode].includes(i)).length)),
    ]),
  ),
}
const pairs = result.rows
  .slice(2)
  .map((r) => Number(r.variants.learned.supported) - Number(r.variants.direct.supported))
const wins = pairs.filter((x) => x > 0).length,
  losses = pairs.filter((x) => x < 0).length
// Two-sided exact sign test conditional on the discordant pairs.
let choose = 1,
  total = 1
for (let i = 1; i <= Math.min(wins, losses); i++) {
  choose *= (wins + losses + 1 - i) / i
  total += choose
}
result.transfer = {
  pairs,
  wins,
  losses,
  exactTwoSided: Math.min(1, (2 * total) / 2 ** (wins + losses)),
}
result.peakKiB = process.resourceUsage().maxRSS
console.log(result.summary, result.retrieval, result.transfer)
console.table(result.models)
writeFileSync('docs/deep-results.json', JSON.stringify(result, null, 2) + '\n')
