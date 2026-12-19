// Labels and arrival order live outside the planner. Each arm gets a copy of the same archive.
import { queue } from '../engine/queue.mjs'
import { pack, verify } from '../engine/record.mjs'
import { samples, infer } from '../web/plans.js'
import { stages } from '../web/continuous-fixtures.js'
import { cpSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir, cpus, totalmem } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
const dir = mkdtempSync(join(tmpdir(), 'continuous-'))
const input = (x, mode = 'once') => ({ ...x, plan: { ...infer(x.question, x.sources), mode } })
const run = async (q, x, mode) => {
  const { id } = q.create(input(x, mode))
  await drain(q)
  assert.equal(q.get(id).status, 'complete', q.get(id).reason)
  return id
}
async function drain(q) {
  let n = 0
  while (await q.tick()) if (++n > 300) throw Error('Unexpected wake loop')
}
const base = join(dir, 'base')
const report = {
  date: new Date().toISOString(),
  cpu: cpus()[0].model,
  ram: totalmem(),
  node: process.version,
  modelCalls: 0,
  runSeconds: 60,
  arms: [],
}
const scope = (x, from, to) => {
  const copy = structuredClone(x)
  copy.sources[0].locator = copy.sources[0].locator.replace(from, to)
  return copy
}
try {
  const prefix = mkdtempSync(base)
  let q = queue(prefix, 'history')
  const precedents = []
  for (const i of [4, 6]) precedents.push(await run(q, samples[i]))
  for (let i = 0; i < 105; i++)
    await run(q, {
      question: 'Which exhibition opened in room ' + i + '?',
      sources: [
        {
          text: 'The sculpture was on view in gallery ' + i + '.',
          label: 'Gallery register',
          kind: 'Fixture',
          locator: 'Room ' + i,
        },
      ],
    })
  for (const x of [
    scope(stages[1], 'Minutes', 'Seconds'),
    scope(stages[1], 'Work orders', 'Payroll'),
  ])
    await run(q, x)
  report.prefix = q.archive.summary().coverage
  assert.equal(q.list().length, 100)
  assert(!q.list().some((x) => precedents.includes(x.id)))
  q.close()
  if (process.env.OE_SAVE_PREFIX)
    cpSync(prefix, process.env.OE_SAVE_PREFIX, {
      recursive: true,
      errorOnExist: true,
      force: false,
    })
  for (const [name, options] of Object.entries({
    isolated: { reactivate: false, backward: false, transfer: false },
    lexical: { reactivate: false, backward: false, transfer: false },
    noBackward: { backward: false },
    noWake: { reactivate: false },
    noTransfer: { transfer: false },
    full: {},
  })) {
    const folder = join(dir, name)
    cpSync(prefix, folder, { recursive: true })
    q = queue(folder, 'comparison', false, options)
    const root = await run(q, stages[0], 'keep')
    const leads = name === 'lexical' ? q.knowledge.related(stages[0].question).length : 0
    const start = performance.now()
    q.create(input(stages[1]))
    for (let i = 0; i < 8 && q.archive.status(root).state !== 'running'; i++)
      if (!(await q.tick())) break
    q.close()
    q = queue(folder, 'comparison', false, options)
    await drain(q)
    const joinMs = Math.round(performance.now() - start)
    const middle = q.archive.status(root)
    const then = performance.now()
    await run(q, stages[2])
    const correctedMs = Math.round(performance.now() - then)
    const before = q.archive.status(root)
    await run(q, stages[2])
    await run(q, stages[1])
    await run(q, { question: 'Is the sculpture still on view?', sources: [] })
    const d = q.archive.status(root)
    assert.equal(d.revision, before.revision)
    const records = d.history.map((w) => q.get(w.id))
    const actual = records.map((r) => {
      const pkg = pack(r)
      assert(verify(pkg).assembly.verified)
      return [r.assembly.delta, ...(r.steps.at(-1).artifact.matched || []).map((x) => x.delta)]
    })
    const expected = options.reactivate === false ? [[1]] : [[1], [1, -2, -2], [1.75, 1, -2]]
    assert.deepEqual(actual, expected)
    const methods = records[0].assembly.methods.map((x) => x.run)
    assert(methods.every((id) => precedents.includes(id)))
    const spent = records.flatMap((r) => r.steps.map((s) => s.usage))
    const item = {
      name,
      leads,
      priorMethods: methods.length,
      actual,
      changes: d.revision - 1,
      missed: 3 - d.revision,
      incorrectLinks: methods.filter((x) => !precedents.includes(x)).length,
      falseReopenings: d.revision - before.revision,
      joinMs: middle.revision > 1 ? joinMs : null,
      correctedMs: before.revision === 3 ? correctedMs : null,
      peakWorkerKiB: Math.max(...spent.map((x) => x.peakKiB)),
      workerMs: spent.reduce((a, b) => a + b.wallMs, 0),
    }
    if (name === 'full') {
      const saved = pack(records.at(-1))
      q.archive.rebuild()
      await drain(q)
      assert.deepEqual(pack(q.get(d.current)), saved)
      assert.equal(q.archive.checkRefs(saved.record), 5)
      const reconstructed = await run(q, stages[0])
      assert.deepEqual(q.get(reconstructed).sources, saved.record.sources)
      assert.deepEqual(
        q.get(reconstructed).steps.at(-1).artifact,
        saved.record.steps.at(-1).artifact,
      )
      report.rebuilt = q.archive.summary().coverage
      assert.deepEqual(
        precedents.map((id) => q.get(id).steps.at(-1).artifact.reversed),
        [true, true],
      )
    }
    q.close()
    const db = new DatabaseSync(join(folder, 'archive.sqlite'), { readOnly: true })
    item.duplicateEffects = db
      .prepare(
        "select count(*) n from (select run,step from attempts where outcome='committed' group by run,step having count(*)>1)",
      )
      .get().n
    db.close()
    assert.equal(item.duplicateEffects, 0)
    report.arms.push(item)
  }
  // Real, previously committed OpenExplora enumeration logs. No expected outcome.
  const data = JSON.parse(readFileSync('docs/box-count.json'))
  const make = (question, role, lines) => ({
    question,
    sources: [
      {
        kind: 'Experiment log',
        label: 'OpenExplora box counts',
        locator:
          'OE1|' +
          role +
          '|box-count|OpenExplora|2026-12-18|capacity-length|Lists using more boxes (%)|1',
        text: lines.join('\n'),
      },
    ],
  })
  q = queue(mkdtempSync(join(dir, 'real')), 'cost-log')
  const id = await run(
    q,
    make('How often did the constraint increase the number of boxes by list length?', 'measure', [
      'Case,Length,Lists using more boxes (%)',
      ...data.map((x) =>
        [x.capacity + '-' + x.n, x.n, +((100 * x.moreBoxes) / x.total).toFixed(5)].join(','),
      ),
    ]),
    'keep',
  )
  await run(
    q,
    make('Which capacity was tested for each case?', 'condition', [
      'Case,Capacity',
      ...data.toReversed().map((x) => [x.capacity + '-' + x.n, x.capacity + ' kg'].join(',')),
    ]),
  )
  const end = pack(q.get(q.archive.status(id).current))
  verify(end)
  assert.equal(end.story.type, 'matched')
  assert.equal(q.archive.status(id).revision, 2)
  report.real = {
    source: 'docs/box-count.json',
    measure: 'Percentage of lists requiring more boxes, equal weight per capacity',
    revision: q.archive.status(id).revision,
    comparisons: end.story.comparisons,
  }
  q.close()
  console.table(report.arms)
  writeFileSync('docs/continuity-results.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
