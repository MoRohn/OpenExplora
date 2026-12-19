// Provisional cases. Commit or hash the runtime before constructing the external inputs.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir, cpus, totalmem } from 'node:os'
import { gzipSync, brotliCompressSync, constants } from 'node:zlib'
import assert from 'node:assert/strict'
const hash = (x) => createHash('sha256').update(x).digest('hex')
const root = process.cwd(),
  before = 'a5b50719f01134cfc5cf5c23a3188697e5219299'
const scratch = mkdtempSync(join(tmpdir(), 'oe-independent-'))
const git = (...args) => execFileSync('git', args, { maxBuffer: 50000000 })
const freeze = Object.fromEntries(
  git('ls-files', 'web', 'engine', 'server.mjs', 'package.json')
    .toString()
    .trim()
    .split('\n')
    .map((x) => [x, hash(readFileSync(x))]),
)
const report = {
  before,
  at: new Date().toISOString(),
  runtime: hash(JSON.stringify(freeze)),
  components: freeze,
  hardware: cpus()[0].model,
  memory: totalmem(),
  node: process.version,
  budget: 60,
  independent: false,
  runs: [],
}
writeFileSync(join(scratch, 'frozen.json'), JSON.stringify(report))
const ask = (question, ...texts) => ({
  question,
  sources: texts.map((text, i) => ({
    text,
    kind: 'Reviewed text',
    label: 'Source ' + (i + 1),
    locator: 'Local extract',
  })),
})
const paired = ['File,Gzip (bytes),Brotli (bytes)']
for (const name of ['solar', 'cadence', 'packing', 'retrieval'])
  for (const part of ['index.html', 'record.json']) {
    const raw = execFileSync('unzip', ['-p', 'examples/' + name + '.zip', part])
    paired.push(
      [
        name + '-' + part,
        gzipSync(raw, { level: 5 }).length,
        brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length,
      ].join(','),
    )
  }
const p = 'Is the paired change robust to an outlier?'
const data = 'Chamber,First (K),Second (K)\nU,101,103\nV,112,113\nW,99,'
const inputs = [
  [
    'existing',
    ask('Does packing the heaviest items first always use the fewest boxes?'),
    (pkg) => pkg.story.type === 'packing',
  ],
  [
    'storage',
    ask('Is the paired difference in size robust to a single observation?', paired.join('\n')),
    (pkg) => pkg.story.decision.artifact.mean === -439.875,
  ],
  ['direction', ask(p, data + '102'), (pkg) => pkg.story.decision.artifact.branch === 'sign check'],
  ['influential', ask(p, data + '91'), (pkg) => pkg.story.decision.artifact.branch === 'median'],
  [
    'rule',
    ask(
      'Infer the formula for Index.',
      'Cell,North,West,Offset,Index\nx,5,2,3,8\ny,4,9,1,10\nz,10,6,5,15\nw,6,4,2,8\nv,9,11,8,19\ns,14,7,6,20',
    ),
    (pkg) =>
      pkg.story.decision.artifact.predictions?.every((x) => x.pass) &&
      pkg.story.decision.artifact.predictions.length === 6,
  ],
  [
    'incomplete',
    ask(
      'Which order best meets the deadlines?',
      'Key,Mode,Duration,Deadline\nx,R,4,15\ny,S,3,10',
      'Durations and cutoffs in minutes.',
    ),
    (pkg) =>
      pkg.story.decision.artifact.type === 'collection protocol' &&
      /Measure elapsed/.test(pkg.story.lead),
  ],
  [
    'transfer',
    ask(
      'Should we reorder this batch to meet deadlines?',
      'Key,Mode,Duration,Deadline\nx,R,4,15\ny,S,3,4\nz,R,1,16',
      '1 resource. All times in minutes. A reset takes 2 minutes.',
    ),
    (pkg) =>
      pkg.story.decision.artifact.options?.[2].late === 0 &&
      pkg.story.decision.artifact.options[2].elapsed === 10,
  ],
]
try {
  execFileSync('tar', ['xf', '-', '-C', scratch], {
    input: git('archive', before, 'engine', 'web'),
  })
  const old = await import(join(scratch, 'web/plans.js'))
  for (const arm of ['original', 'disabled', 'full']) {
    const base = arm === 'original' ? scratch : root
    process.chdir(base)
    const { queue } = await import(join(base, 'engine/queue.mjs'))
    const { pack, verify } = await import(join(base, 'engine/record.mjs'))
    const { infer } = await import(join(base, 'web/plans.js'))
    for (const [name, x, score] of inputs) {
      const q = queue(mkdtempSync(join(scratch, 'db-')), 'test', false, { pressure: () => '' })
      try {
        const start = performance.now()
        const plan = (arm === 'disabled' ? old.infer : infer)(x.question, x.sources)
        const { id } = q.create({ ...x, plan })
        let n = 0
        while (await q.tick()) assert(++n < 30)
        const r = q.get(id),
          pkg = pack(r)
        verify(pkg)
        const elapsed = Math.round(performance.now() - start)
        const op = r.steps[0].artifact.compiled
        const result = {
          arm,
          name,
          method: plan.method,
          status: r.status,
          level: op?.level || (plan.method === 'procedure' ? 'abstain' : 'existing'),
          correct: !!(pkg.story && score(pkg)),
          answer: pkg.story?.title,
          ms: elapsed,
          peakKiB: Math.max(...r.steps.map((x) => x.usage.peakKiB)),
          steps: r.steps.map((x) => x.next),
        }
        if (op) {
          result.operations = op.nodes.map((n) => n.op)
          result.shape = hash(
            JSON.stringify(
              [
                op.nodes.map((n) => [n.op, n.from, n.pass, n.fail]),
                op.code.expression || op.code.advance || op.code.delta,
              ],
              (key, x) => (typeof x === 'number' ? '#' : x),
            ),
          )
          if (op.code.rule) result.rule = op.code.rule
        }
        report.runs.push(result)
        console.log(arm, name, result.correct, result.answer, result.rule || '')
      } finally {
        q.close()
      }
    }
  }
  report.inputs = inputs.map(([name, x]) => ({ name, ...x }))
  for (const [file, sum] of Object.entries(freeze)) assert.equal(hash(readFileSync(file)), sum)
  writeFileSync('docs/procedure-results.json', JSON.stringify(report, null, 2) + '\n')
  assert(report.runs.filter((x) => x.arm === 'full').every((x) => x.correct))
} finally {
  process.chdir(root)
  rmSync(scratch, { recursive: true, force: true })
}
