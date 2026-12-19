import { assistant } from '../engine/model.mjs'
import { discrepancy, cadence } from '../web/discovery-fixtures.js'
import { infer } from '../web/plans.js'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
if (!process.env.OE_DISCOVERY_MODELS || !process.env.OE_LLAMA_SERVER)
  throw Error(
    'Set OE_DISCOVERY_MODELS and OE_LLAMA_SERVER to the local model directory and llama-server executable.',
  )
const trials = []
for (let i = 0; i < 3; i++) {
  const a = assistant(resolve(process.env.OE_DISCOVERY_MODELS))
  try {
    for (const x of [cadence, discrepancy]) {
      const { spec, suggestions, usage, ms } = await a.run('rivals', {
        ...x,
        plan: infer(x.question, x.sources),
      })
      console.log(ms, usage)
      trials.push({ study: x.subject, suggestions, usage, ms, model: spec.sha256 })
    }
  } finally {
    await a.close()
  }
}
writeFileSync(
  'docs/discovery-model.json',
  JSON.stringify({ date: new Date().toISOString(), node: process.version, trials }, null, 2) + '\n',
)
