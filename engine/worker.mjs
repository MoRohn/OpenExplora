import { qualifyMethod } from './transfer.mjs'
import { observe } from './observe.mjs'
import { verify } from './record.mjs'
import { readFileSync } from 'node:fs'
try {
  const { action, data } = JSON.parse(readFileSync(0, 'utf8'))
  const start = performance.now()
  const result =
    action === 'verify' ? verify(data) : action === 'qualify' ? qualifyMethod(data) : observe(data)
  if (action === 'step')
    result.usage = {
      ms: +(performance.now() - start).toFixed(3),
      peakKiB: process.resourceUsage().maxRSS,
    }
  process.stdout.write(JSON.stringify({ result }))
} catch (e) {
  process.stdout.write(JSON.stringify({ error: e.message }))
}
