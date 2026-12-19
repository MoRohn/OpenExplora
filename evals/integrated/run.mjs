import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { caseOf, streams } from './learning.mjs'
import { forecast } from './forecast.mjs'
import { discover, calculate } from '../../engine/research.mjs'
import { contextFor } from '../../engine/context.mjs'
import { reserve, seal } from '../../engine/governor.mjs'
const dir = mkdtempSync(join(tmpdir(), 'oe-comparison-'))
console.log('Fresh report directory', dir)
const save = (name, x) =>
  writeFileSync(join(dir, name), typeof x === 'string' ? x : JSON.stringify(x, null, 2) + '\n')
const run = (...args) =>
  execFileSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 8000000 })
const protocol = JSON.parse(readFileSync('evals/integrated/protocol.json'))
save('probe.log', run('evals/integrated/OpenExplora_Evidence_Probe.mjs', '--strict'))
save(
  'checks.log',
  run(
    '--test',
    'tests/integrated.test.mjs',
    'tests/guide.test.mjs',
    'tests/glimmer.test.mjs',
    'tests/archive-search.test.mjs',
    'tests/learning.test.mjs',
    'tests/continuity.test.mjs',
    'tests/procedure.test.mjs',
  ),
)
const rows = []
function evaluate(arm, d, seed) {
  const start = performance.now()
  const integrated = !['incumbent', 'noGraph'].includes(arm)
  const t = discover(d.question, d.sources, {
    integrated,
    learn: arm !== 'noGraph',
    strategy: ['random', 'exact', 'beam', 'uct'].includes(arm) ? arm : 'greedy',
    seed,
  })
  // Counterfactuals are local only. Keep the same candidate pool and
  // acquisition ceiling. Never project a deliberately weakened result to Studio.
  if (arm === 'noGovernor') {
    t.selected = t.needs.map((x) => x.source)
    delete t.inspection
  }
  if (arm === 'noConflict')
    t.quality = t.quality.filter((i) => !d.sources[i].text.includes('Replaces edition'))
  const retrieved = performance.now()
  const c = calculate(d.sources, t)
  const computed = performance.now()
  const x = contextFor(d, t.selected, c, arm !== 'raw', t)
  const finished = performance.now()
  return {
    arm,
    seed,
    status: c.status,
    percent: (arm === 'calendarOnly' ? c.calendar : c.current)?.percent ?? null,
    count: c.current?.groups.map((g) => g.n),
    complete: !x.blocked && x.packet.coverage.every((v) => !v.required || v.present),
    blocked: x.blocked,
    searches: t.log.length,
    bytes: x.packet.bytes,
    inspection: t.inspection?.log.map((s) => ({ id: s.selected, rollouts: s.tree?.rollouts || 0 })),
    retrievalMs: retrieved - start,
    computeMs: computed - retrieved,
    packMs: finished - computed,
    totalMs: finished - start,
  }
}
const strategies = [
  'incumbent',
  'noGraph',
  'noGovernor',
  'noConflict',
  'calendarOnly',
  'raw',
  'greedy',
  'uct',
  'beam',
  'random',
  'exact',
]
for (const [i, seed] of protocol.seeds.entries()) {
  for (let k = 0; k < 12; k++) {
    const d = caseOf(k, 50 + i)
    for (const edit of ['original', 'irrelevant', 'changed', 'inapplicable']) {
      const trial = structuredClone(d)
      const table = trial.sources.find((s) => s.text.startsWith('Dataset,'))
      if (edit === 'changed') table.text = table.text.replaceAll(',3.000000', ',9.000000')
      if (edit === 'irrelevant')
        trial.sources.push({
          text: 'Unrelated comments on sunlight.',
          kind: 'Synthetic',
          label: 'Notice',
          locator: 'Different site',
        })
      if (edit === 'inapplicable')
        trial.sources.push({
          text: 'R986 considers 0 a valid shutdown in all rows. Edition 99.',
          kind: 'Synthetic',
          label: 'Notice',
          locator: 'Different register',
        })
      const expected = k % 4 < 2 ? (edit === 'changed' ? 50 : -50) : null
      const digest = seal(trial)
      for (const arm of (i + k) % 2 ? [...strategies].reverse() : strategies) {
        const result = evaluate(arm, trial, seed)
        const supported = result.complete && expected !== null && result.percent === expected
        const abstain = expected === null && result.percent === null
        const falseCertainty = result.percent !== null && result.percent !== expected
        const failure = falseCertainty
          ? 'VMF'
          : !result.complete
            ? 'IHD/context'
            : !supported && !abstain
              ? 'IIF'
              : null
        rows.push({
          family: k % 4,
          id: digest,
          edit,
          expected,
          ...result,
          supported,
          abstain,
          falseCertainty,
          failure,
        })
      }
    }
  }
}
save('cases.jsonl', rows.map((x) => JSON.stringify(x)).join('\n') + '\n')
const scores = Object.fromEntries(
  strategies.map((a) => {
    const rs = rows.filter((x) => x.arm === a)
    const count = (k) => rs.filter((x) => x[k]).length
    const byFamily = Object.values(Object.groupBy(rs, (x) => x.family)).map(
      (xs) => xs.filter((x) => x.supported || x.abstain).length / xs.length,
    )
    const peers = rows.filter((x) => x.arm === 'incumbent')
    const change = rs.map((x, i) => +x.supported - Number(peers[i].supported))
    return [
      a,
      {
        n: rs.length,
        supported: count('supported'),
        abstained: count('abstain'),
        falseCertainty: count('falseCertainty'),
        blocked: count('blocked'),
        byFamily,
        worst: Math.min(...byFamily),
        wins: change.filter((x) => x > 0).length,
        losses: change.filter((x) => x < 0).length,
        ties: change.filter((x) => !x).length,
        engineMs: rs.reduce((v, x) => v + x.totalMs, 0),
      },
    ]
  }),
)
const start = performance.now(),
  learning = streams(),
  trainingAndReplayMs = performance.now() - start
save('policies.json', learning)
save('transfer.json', JSON.parse(run('evals/integrated/transfer.mjs')))
const forecasts = { annual: forecast(), sensors: forecast(false) }
save('forecast.json', forecasts)
const archive = process.env.OE_MUSE_HOME ? JSON.parse(run('evals/glimmer/planning.mjs')) : []
save('memory.json', archive)
if (process.env.OE_BROWSER_TESTS === '1') save('intake.log', run('evals/integrated/intake.mjs'))
const profile = JSON.parse(run('evals/integrated/profile.mjs'))
save('profile.json', profile)
const result = {
  foregroundP95Ratio: profile.ratio,
  intake: process.env.OE_BROWSER_TESTS === '1',
  protocol: seal(protocol),
  host: { arch: process.arch, node: process.version },
  scores,
  forecast: Object.fromEntries(
    Object.entries(forecasts).map(([k, r]) => [
      k,
      {
        pooled: r.result,
        groups: r.groups.length,
        both: r.both,
        routedBoth: r.routedWins,
        worst: r.worst.group,
        interval: r.clusterInterval,
      },
    ]),
  ),
  trainingAndReplayMs,
  learning: learning.map((r) => r.final),
  reserveMs: {
    fixed: reserve(60000),
    dynamic: reserve(60000, true, 5, Math.ceil(Math.max(...rows.map((x) => x.totalMs)))),
  },
  archiveTrials: archive.length,
  limitations: [
    'Related variants within four hand-built structures. No independent confidence interval.',
    'Engine timings exclude model, UI and durable writes.',
    'Historical forecast cohorts. No blind external audit.',
  ],
  promotion: false,
}
save('comparison.json', result)
console.table(scores)
console.log(result.learning)
assert.equal(scores.greedy.falseCertainty, 0)
assert.equal(scores.greedy.supported, 72)
assert.equal(scores.greedy.abstained, 72)
