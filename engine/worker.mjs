import { qualifyMethod } from './transfer.mjs'
import { observe } from './observe.mjs'
import { verify } from './record.mjs'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
function evaluate({ action, data }) {
  const start = performance.now()
  const result =
    action === 'verify' ? verify(data) : action === 'qualify' ? qualifyMethod(data) : observe(data)
  if (action === 'step')
    result.usage = {
      ms: +(performance.now() - start).toFixed(3),
      peakKiB: process.resourceUsage().maxRSS,
    }
  return result
}
if (process.argv.includes('--steps')) {
  let sources, id
  for await (const line of createInterface({ input: process.stdin })) {
    try {
      const { data } = JSON.parse(line)
      if (id && id !== data.id) throw Error('Worker ownership changed')
      id = data.id
      if (data.sources) sources = data.sources
      if (!sources || !id) throw Error('Missing source prefix')
      const result = evaluate({ action: 'step', data: { ...data, sources } })
      process.stdout.write(JSON.stringify({ result }) + '\n')
      if (result.done) break
    } catch (e) {
      process.stdout.write(JSON.stringify({ error: e.message }) + '\n')
      break
    }
  }
} else {
  try {
    process.stdout.write(JSON.stringify({ result: evaluate(JSON.parse(readFileSync(0, 'utf8'))) }))
  } catch (e) {
    process.stdout.write(JSON.stringify({ error: e.message }))
  }
}
