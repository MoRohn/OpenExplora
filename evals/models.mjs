// Exercise the same Glimmer advisor used by Studio, on original inputs only.
import { assistant, spec } from '../engine/model.mjs'
import { qualify } from '../engine/learning.mjs'
import { infer } from '../web/plans.js'
import { directive } from '../engine/record.mjs'
import { cadence, discrepancy } from '../web/discovery-fixtures.js'
import { writeFileSync } from 'node:fs'
import { tasks } from './research-set.mjs'
const client = assistant('.data/local')
const trials = []
export async function assess(action, d, options = {}) {
  const input =
    action === 'propose'
      ? d
      : directive({
          ...d,
          plan: { ...infer(d.question, d.sources), lesson: options.coverage === true },
        })
  const t = performance.now()
  try {
    const { suggestions, attempts, output, support, usage } = await client.run(
      action,
      input,
      options,
    )
    trials.push({
      action,
      options,
      output,
      suggestions,
      usage,
      attempts,
      support,
      ms: Math.round(performance.now() - t),
    })
  } catch (e) {
    trials.push({
      action,
      error: e.message,
      code: e.code,
      calls: e.calls,
      ms: Math.round(performance.now() - t),
    })
  }
  console.log(
    action,
    trials.at(-1).ms,
    trials.at(-1).error || trials.at(-1).attempts?.at(-1)?.valid || trials.at(-1).output?.method,
  )
}
try {
  if (!client.status().installed)
    throw Error('Install Glimmer or point OE_MUSE_HOME at the installed environment.')
  const mode = process.argv[2] || 'all'
  if (mode === 'all' || mode === 'planning') {
    await assess('propose', { question: 'Can I ship these items in fewer boxes?', passages: [] })
    const question =
      'I run a small print shop. Would grouping jobs by paper help us meet more pickup deadlines? If there is a better order, give me one. Meeting deadlines matters most. If two schedules meet the same number, finish the whole batch as early as possible.'
    const sources = [
      'Job,Paper,Minutes,Due\nA,X,3,15\nB,Y,4,15\nC,X,6,36\nD,Y,6,35\nE,X,6,30',
      'One printer handles one job at a time without interruption. All jobs are ready at opening. Times are in minutes from opening. The first paper load is free. Switching paper takes three minutes. Finishing exactly at the deadline counts. Current practice is the listed order.',
    ].map((text, i) => ({ text, kind: 'Text', label: 'Note ' + i, locator: 'Reviewed' }))
    await assess('critique', { question, sources })
    for (const x of [cadence, discrepancy]) await assess('rivals', x)
  }
  if (!['reader', 'assisted', 'all', 'planning'].includes(mode))
    throw Error('Use reader, planning or assisted')
  const assisted = mode === 'assisted'
  if (assisted && !qualify().accepted) throw Error('Coverage validation failed.')
  if (mode !== 'planning')
    for (const { d } of tasks)
      await assess(
        'reader',
        d,
        assisted
          ? { measurement: true, coverage: true, strategy: 'coverage' }
          : { measurement: false },
      )
  writeFileSync('docs/learning/' + mode + '.json', JSON.stringify({ spec, trials }, null, 2) + '\n')
  if (trials.some((x) => x.error)) process.exitCode = 1
} finally {
  await client.close()
}
